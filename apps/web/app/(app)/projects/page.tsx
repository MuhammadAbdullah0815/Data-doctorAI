"use client";

import { FolderKanban, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { NewProjectDialog } from "@/components/projects/new-project-dialog";
import { ProjectCard } from "@/components/projects/project-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjects } from "@/hooks/use-projects";

export default function ProjectsPage() {
  const { data, isLoading } = useProjects({ page_size: 100 });
  const [search, setSearch] = useState("");

  const projects = useMemo(() => {
    const items = data?.items ?? [];
    if (!search.trim()) return items;
    const query = search.toLowerCase();
    return items.filter(
      (project) =>
        project.name.toLowerCase().includes(query) ||
        project.description.toLowerCase().includes(query),
    );
  }, [data?.items, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {data?.total ?? 0} analysis {data?.total === 1 ? "workspace" : "workspaces"}
          </p>
        </div>
        <NewProjectDialog />
      </div>

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search projects..."
          className="pl-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-52 w-full" />
          ))}
        </div>
      ) : projects.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : search ? (
        <EmptyState
          icon={Search}
          title="No matching projects"
          description="Try a different name or clear the search."
        />
      ) : (
        <EmptyState
          icon={FolderKanban}
          title="Create your first project"
          description="A project contains one dataset workflow, from problem definition through final validation."
          action={
            <NewProjectDialog
              trigger={
                <span className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
                  <Plus className="h-4 w-4" />
                  New project
                </span>
              }
            />
          }
        />
      )}
    </div>
  );
}
