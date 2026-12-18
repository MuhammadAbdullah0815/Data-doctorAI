"use client";

import { useParams } from "next/navigation";

import { ProjectHeader } from "@/components/projects/project-header";

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  return (
    <div className="-mx-4 -mt-6 sm:-mx-6 lg:-mx-8 lg:-mt-8">
      <ProjectHeader projectId={params.id} />
      <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
    </div>
  );
}
