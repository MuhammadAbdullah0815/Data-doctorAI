import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  GitBranch,
  LineChart,
  LockKeyhole,
  Scissors,
  ShieldCheck,
  Sparkles,
  Target,
  TestTube2,
  Zap,
} from "lucide-react";
import Link from "next/link";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const STEPS = [
  { icon: Target, label: "Define", text: "Goal, task type, target, constraints" },
  { icon: Database, label: "Profile", text: "Upload CSV or Excel, inspect quality" },
  { icon: Scissors, label: "Clean", text: "Approve safe, reversible fixes" },
  { icon: GitBranch, label: "Split", text: "Train, validate, lock the test set" },
  { icon: BrainCircuit, label: "Train", text: "Leakage-safe pipelines and tuning" },
  { icon: TestTube2, label: "Validate", text: "One final, honest test-set evaluation" },
];

const FEATURES = [
  {
    icon: FileSpreadsheet,
    title: "Real datasets, not demos",
    description:
      "Upload CSV or Excel files, detect encodings, validate schemas, and keep immutable raw versions.",
  },
  {
    icon: BarChart3,
    title: "Exploratory analysis that explains",
    description:
      "Distributions, missingness, correlations, class balance, and plain-language warnings with every column profile.",
  },
  {
    icon: ShieldCheck,
    title: "Leakage-safe by design",
    description:
      "Every learned preprocessing step fits inside the training pipeline. Imputation and scaling never touch validation or test rows.",
  },
  {
    icon: LockKeyhole,
    title: "A locked test set",
    description:
      "The test partition stays untouched until final validation, so reported performance is honest.",
  },
  {
    icon: LineChart,
    title: "Metrics and error analysis",
    description:
      "R², RMSE, MAE, F1, ROC AUC, confusion matrices, residual plots, and per-class diagnostics.",
  },
  {
    icon: Zap,
    title: "Reproducible experiments",
    description:
      "Every run stores its seed, split, feature plan, parameters, and metrics for auditability.",
  },
];

export default function Home() {
  return (
    <div className="min-h-screen overflow-hidden">
      <header className="sticky top-0 z-40 border-b bg-background/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight">Data Doctor AI</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
            <a href="#workflow" className="transition hover:text-foreground">
              Workflow
            </a>
            <a href="#features" className="transition hover:text-foreground">
              Features
            </a>
            <a href="#integrity" className="transition hover:text-foreground">
              Integrity
            </a>
          </nav>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">
                Start free
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="relative grid-bg">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/20 via-background/70 to-background" />
          <div className="relative mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 sm:pt-24 lg:px-8 lg:pb-28">
            <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
              <div className="animate-fade-up">
                <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">
                  <Sparkles className="h-3 w-3" />
                  A complete, connected data science workflow
                </Badge>
                <h1 className="mt-5 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                  From raw spreadsheet to{" "}
                  <span className="gradient-text">defensible model</span>, without the
                  notebook chaos.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
                  Data Doctor AI guides you through profiling, cleaning, feature
                  preparation, splitting, training, and evaluation in one auditable
                  workspace. No fake placeholders. No leakage surprises.
                </p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Button asChild size="lg">
                    <Link href="/register">
                      Start your first project
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link href="/login">Sign in</Link>
                  </Button>
                </div>
                <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                  {[
                    "CSV and Excel",
                    "Regression + classification",
                    "Clustering + anomalies",
                    "Exportable results",
                  ].map((item) => (
                    <span key={item} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative animate-fade-up [animation-delay:120ms]">
                <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-primary/15 via-accent/10 to-transparent blur-2xl" />
                <div className="relative rounded-3xl border bg-card/90 p-4 shadow-glow backdrop-blur">
                  <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
                      <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
                      <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      customer_churn.csv
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    {[
                      { label: "Rows", value: "360" },
                      { label: "Columns", value: "10" },
                      { label: "Quality flags", value: "2" },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-xl border bg-background/60 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          {stat.label}
                        </p>
                        <p className="mt-1 text-xl font-semibold">{stat.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 rounded-xl border bg-background/60 p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium">Workflow progress</p>
                      <span className="text-xs text-primary">73%</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-muted">
                      <div className="h-2 w-[73%] rounded-full bg-gradient-to-r from-primary to-accent" />
                    </div>
                    <div className="mt-4 space-y-2">
                      {[
                        ["Problem definition", "Complete"],
                        ["Data upload", "Complete"],
                        ["Cleaning", "Complete"],
                        ["Feature preparation", "In progress"],
                        ["Final validation", "Locked"],
                      ].map(([label, state]) => (
                        <div
                          key={label}
                          className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-xs"
                        >
                          <span className="flex items-center gap-2">
                            <CheckCircle2
                              className={
                                state === "In progress"
                                  ? "h-3.5 w-3.5 text-primary"
                                  : state === "Locked"
                                    ? "h-3.5 w-3.5 text-muted-foreground/50"
                                    : "h-3.5 w-3.5 text-success"
                              }
                            />
                            {label}
                          </span>
                          <span className="text-muted-foreground">{state}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-primary">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Test set locked. Validation metrics are safe to compare.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="workflow" className="border-y bg-card/40">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                One guided workflow
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                Every decision has a home
              </h2>
              <p className="mt-3 text-muted-foreground">
                Eleven connected stages replace scattered notebooks, ad-hoc scripts, and
                ambiguous handoffs.
              </p>
            </div>
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              {STEPS.map((step, index) => (
                <div key={step.label} className="relative rounded-2xl border bg-card p-4">
                  <span className="text-[10px] font-medium text-muted-foreground">
                    0{index + 1}
                  </span>
                  <step.icon className="mt-3 h-5 w-5 text-primary" />
                  <p className="mt-3 text-sm font-semibold">{step.label}</p>
                  <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                    {step.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                Built for real work
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight">
                The details that make analysis trustworthy
              </h2>
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              Designed for students and analysts who need to explain every result, not
              just produce a chart.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="group rounded-2xl border bg-card p-6 transition hover:-translate-y-0.5 hover:shadow-soft"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="integrity" className="border-y bg-slate-950 text-slate-100">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <Badge className="border-white/10 bg-white/5 text-teal-300">
                <ShieldCheck className="h-3 w-3" />
                Methodology first
              </Badge>
              <h2 className="mt-4 text-3xl font-semibold tracking-tight">
                No leakage. No hidden test peeking. No invented metrics.
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-7 text-slate-400">
                Learned transformations are fitted on training data only. The test
                partition is locked after splitting. Tuning uses validation folds. Final
                validation runs exactly once and records the result.
              </p>
              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {[
                  ["Fitted on train only", "Imputation, scaling, encoding, selection"],
                  ["Locked test set", "No reuse without an explicit warning"],
                  ["Reproducible seeds", "Every split and run is recorded"],
                  ["Auditable stages", "Config, approvals, and run history"],
                ].map(([title, text]) => (
                  <div key={title} className="rounded-xl border border-white/10 bg-white/5 p-4">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <CheckCircle2 className="h-4 w-4 text-teal-300" />
                      {title}
                    </p>
                    <p className="mt-1.5 text-xs leading-5 text-slate-400">{text}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="relative">
              <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Model evaluation</p>
                  <Badge className="border-white/10 bg-teal-400/10 text-teal-300">
                    Validation
                  </Badge>
                </div>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {[
                    ["ROC AUC", "0.842"],
                    ["F1 score", "0.791"],
                    ["Precision", "0.806"],
                    ["Recall", "0.777"],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        {label}
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/60 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Feature influence
                  </p>
                  <div className="mt-4 space-y-3">
                    {[
                      ["Contract type", 82],
                      ["Tenure", 67],
                      ["Monthly charges", 54],
                      ["Support calls", 38],
                    ].map(([label, width]) => (
                      <div key={label as string}>
                        <div className="flex justify-between text-[11px] text-slate-400">
                          <span>{label}</span>
                          <span>{width}%</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-white/10">
                          <div
                            className="h-1.5 rounded-full bg-gradient-to-r from-teal-400 to-cyan-400"
                            style={{ width: `${width}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-accent/10 p-8 sm:p-12">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/15 blur-3xl" />
            <div className="relative flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div>
                <h2 className="max-w-xl text-3xl font-semibold tracking-tight">
                  Bring a dataset. Leave with a defensible analysis.
                </h2>
                <p className="mt-3 max-w-xl text-sm text-muted-foreground">
                  Create a project, upload your file, and follow the workflow from
                  problem definition to final validation.
                </p>
              </div>
              <Button asChild size="lg" className="shrink-0">
                <Link href="/register">
                  Create an account
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Sparkles className="h-3 w-3" />
            </span>
            Data Doctor AI
          </div>
          <p>Built for honest, reproducible data analysis.</p>
        </div>
      </footer>
    </div>
  );
}
