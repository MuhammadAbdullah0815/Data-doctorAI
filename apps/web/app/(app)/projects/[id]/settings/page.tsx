"use client";

import { Loader2, Save, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDeleteProject, useProject, useUpdateProject } from "@/hooks/use-projects";
import { getApiErrorMessage } from "@/lib/api";
import { formatDate } from "@/lib/utils";

export default function ProjectSettingsPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const { data: project } = useProject(projectId);
  const update = useUpdateProject(projectId);
  const remove = useDeleteProject(projectId);
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!project || hydrated) return;
    setName(project.name);
    setDescription(project.description);
    setHydrated(true);
  }, [project, hydrated]);

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Project settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rename the project, update its description, or delete it permanently.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Project details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="project-name">Name</Label>
            <Input
              id="project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-description">Description</Label>
            <Textarea
              id="project-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={4000}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Created {formatDate(project?.created_at)} · last updated{" "}
            {formatDate(project?.updated_at)}
          </p>
          <Button
            onClick={() =>
              update.mutate(
                { name: name.trim(), description: description.trim() },
                {
                  onSuccess: () => toast.success("Project updated"),
                  onError: (error) => toast.error(getApiErrorMessage(error)),
                },
              )
            }
            disabled={!name.trim() || update.isPending}
          >
            {update.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            Save changes
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/20">
        <CardHeader>
          <CardTitle className="text-base text-destructive">Danger zone</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-md text-sm text-muted-foreground">
            Deleting the project removes its datasets, versions, experiments, and results.
            This cannot be undone.
          </p>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="destructive" className="shrink-0">
                <Trash2 className="h-4 w-4" />
                Delete project
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete this project?</DialogTitle>
                <DialogDescription>
                  This permanently deletes “{project?.name}” and all related data.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline">Cancel</Button>
                <Button
                  variant="destructive"
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => {
                        toast.success("Project deleted");
                        router.push("/projects");
                      },
                      onError: (error) => toast.error(getApiErrorMessage(error)),
                    })
                  }
                >
                  {remove.isPending ? <Loader2 className="animate-spin" /> : null}
                  Delete permanently
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardContent>
      </Card>
    </div>
  );
}
