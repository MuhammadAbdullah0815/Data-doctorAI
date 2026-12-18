"use client";

import {
  ArrowRight,
  Boxes,
  Database,
  FlaskConical,
  FolderKanban,
  Plus,
  Target,
} from "lucide-react";
import Link from "next/link";

import { NewProjectDialog } from "@/components/projects/new-project-dialog";
import { ProjectCard } from "@/components/projects/project-card";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/use-auth";
import { useDashboard, useProjects } from "@/hooks/use-projects";
import { formatRelative, titleCase } from "@/lib/utils";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function DashboardPage() {
  const { data: user } = useCurrentUser();
  const { data, isLoading } = useDashboard();
  const { data: projects, isLoading: projectsLoading } = useProjects({ page_size: 6 });

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{greeting()}, {user?.name?.split(" ")[0]}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Your analysis workspace</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Pick up an existing project or start a new workflow.
          </p>
        </div>
        <NewProjectDialog />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-32 w-full" />
          ))
        ) : (
          <>
            <StatCard
              label="Projects"
              value={data?.counts.projects ?? 0}
              icon={FolderKanban}
              hint="Analysis workspaces"
            />
            <StatCard
              label="Datasets"
              value={data?.counts.datasets ?? 0}
              icon={Database}
              hint="Uploaded dataset families"
            />
            <StatCard
              label="Experiments"
              value={data?.counts.experiments ?? 0}
              icon={FlaskConical}
              hint="Configured model experiments"
            />
            <StatCard
              label="Trained models"
              value={data?.counts.trained_models ?? 0}
              icon={Boxes}
              hint="Completed training runs"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">Recent projects</h2>
            <Link
              href="/projects"
              className="flex items-center gap-1 text-sm text-primary hover:underline"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {projectsLoading ? (
            <div className="grid gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-48 w-full" />
              ))}
            </div>
          ) : projects?.items.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {projects.items.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Target}
              title="No projects yet"
              description="Create your first project to define a problem and upload a dataset."
              action={
                <NewProjectDialog
                  trigger={
                    <span className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
                      <Plus className="h-4 w-4" />
                      Create a project
                    </span>
                  }
                />
              }
            />
          )}
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold tracking-tight">Recent activity</h2>
          <div className="rounded-2xl border bg-card p-2 shadow-sm">
            {isLoading ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-12 w-full" />
                ))}
              </div>
            ) : data?.activity.length ? (
              <div className="divide-y">
                {data.activity.map((item) => (
                  <div key={item.id} className="flex gap-3 px-3 py-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                    <div className="min-w-0">
                      <p className="text-sm">
                        {item.action
                          .split(".")
                          .map((part) => titleCase(part))
                          .join(" · ")}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatRelative(item.created_at)}
                        {item.project_id ? " · project activity" : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Activity will appear here as you work.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
