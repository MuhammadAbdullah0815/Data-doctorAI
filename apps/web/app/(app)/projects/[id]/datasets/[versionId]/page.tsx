"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Download,
  FileSpreadsheet,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { WarningList } from "@/components/datasets/warning-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDatasetVersion, usePreview } from "@/hooks/use-datasets";
import { downloadUrl, getApiErrorMessage } from "@/lib/api";
import { formatBytes, formatDate, formatNumber } from "@/lib/utils";

function CellValue({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground/50">—</span>;
  }
  return <span>{String(value)}</span>;
}

export default function DatasetExplorerPage() {
  const params = useParams<{ id: string; versionId: string }>();
  const projectId = params.id;
  const versionId = params.versionId;
  const { data, isLoading, error } = useDatasetVersion(projectId, versionId);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<string | undefined>();
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const preview = usePreview(projectId, versionId, {
    page,
    page_size: pageSize,
    search: search.trim() || undefined,
    sort_by: sortBy,
    sort_dir: sortDir,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-[560px] w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={FileSpreadsheet}
        title="Dataset version not found"
        description={getApiErrorMessage(error)}
        action={
          <Button asChild variant="outline">
            <Link href={`/projects/${projectId}/workspace/upload`}>
              <ArrowLeft className="h-4 w-4" />
              Back to upload
            </Link>
          </Button>
        }
      />
    );
  }

  const { version, profile, column_details } = data;
  const totalPages = preview.data ? Math.max(1, Math.ceil(preview.data.total / pageSize)) : 1;

  function toggleSort(column: string) {
    if (sortBy === column) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir("asc");
    }
    setPage(1);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href={`/projects/${projectId}/workspace/upload`}
            className="flex items-center gap-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to upload
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {version.original_filename}
            </h1>
            <Badge variant="outline">Version {version.version_number}</Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatNumber(version.rows)} rows · {formatNumber(version.columns)} columns ·{" "}
            {formatBytes(version.file_size)} · uploaded {formatDate(version.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/projects/${projectId}/workspace/eda`}>
              <BarChart3 className="h-4 w-4" />
              Profile & charts
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={downloadUrl(`/projects/${projectId}/datasets/versions/${versionId}/download`)}>
              <Download className="h-4 w-4" />
              Download
            </a>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="preview">
        <TabsList>
          <TabsTrigger value="preview">Preview rows</TabsTrigger>
          <TabsTrigger value="columns">Column profile</TabsTrigger>
          <TabsTrigger value="quality">Quality</TabsTrigger>
        </TabsList>

        <TabsContent value="preview">
          <Card>
            <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Data preview</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  {preview.data ? formatNumber(preview.data.total) : 0} rows match
                  {search ? " the current search" : ""}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search all columns..."
                    className="h-9 w-56 pl-9"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>
                <Select
                  className="h-9 w-auto"
                  value={String(pageSize)}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {[25, 50, 100, 200].map((size) => (
                    <option key={size} value={size}>
                      {size} rows
                    </option>
                  ))}
                </Select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[620px] overflow-auto scrollbar-thin">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur">
                    <tr>
                      <th className="w-12 whitespace-nowrap px-3 py-2.5 text-right font-medium text-muted-foreground">
                        #
                      </th>
                      {(preview.data?.columns ?? []).map((column) => (
                        <th
                          key={column.name}
                          className="whitespace-nowrap px-3 py-2.5 font-medium"
                        >
                          <button
                            className="flex items-center gap-1.5 transition hover:text-primary"
                            onClick={() => toggleSort(column.name)}
                          >
                            {column.name}
                            {sortBy === column.name ? (
                              sortDir === "asc" ? (
                                <ArrowUp className="h-3 w-3" />
                              ) : (
                                <ArrowDown className="h-3 w-3" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 opacity-30" />
                            )}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.isLoading ? (
                      <tr>
                        <td
                          colSpan={profile.columns.length + 1}
                          className="px-3 py-16 text-center text-muted-foreground"
                        >
                          Loading rows...
                        </td>
                      </tr>
                    ) : preview.error ? (
                      <tr>
                        <td
                          colSpan={profile.columns.length + 1}
                          className="px-3 py-16 text-center text-destructive"
                        >
                          {getApiErrorMessage(preview.error)}
                        </td>
                      </tr>
                    ) : preview.data?.rows.length ? (
                      preview.data.rows.map((row, index) => (
                        <tr key={index} className="border-t hover:bg-muted/30">
                          <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                            {(page - 1) * pageSize + index + 1}
                          </td>
                          {preview.data?.columns.map((column) => (
                            <td
                              key={column.name}
                              className="max-w-[280px] truncate whitespace-nowrap px-3 py-2"
                              title={String(row[column.name] ?? "")}
                            >
                              <CellValue value={row[column.name]} />
                            </td>
                          ))}
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={profile.columns.length + 1}
                          className="px-3 py-16 text-center text-muted-foreground"
                        >
                          No rows match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-col gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <span>
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="columns">
          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    {[
                      "Column",
                      "Dtype",
                      "Semantic",
                      "Missing",
                      "Missing %",
                      "Unique",
                      "Mean",
                      "Median",
                      "Min",
                      "Max",
                    ].map((heading) => (
                      <th key={heading} className="whitespace-nowrap px-4 py-3 font-medium">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {column_details.map((column) => (
                    <tr key={column.name} className="border-t">
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{column.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{column.dtype}</td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{column.semantic_type}</Badge>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {column.missing_count}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {column.stats.missing_pct}%
                      </td>
                      <td className="px-4 py-3 tabular-nums text-muted-foreground">
                        {column.unique_count}
                      </td>
                      {["mean", "median", "min", "max"].map((key) => (
                        <td key={key} className="px-4 py-3 tabular-nums text-muted-foreground">
                          {column.stats[key as keyof typeof column.stats] === null ||
                          column.stats[key as keyof typeof column.stats] === undefined
                            ? "—"
                            : String(column.stats[key as keyof typeof column.stats])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="quality">
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Duplicate rows</p>
                <p className="mt-1 text-2xl font-semibold">{formatNumber(profile.duplicate_rows)}</p>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Missing cells</p>
                <p className="mt-1 text-2xl font-semibold">{formatNumber(profile.missing_cells)}</p>
              </div>
              <div className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Warnings</p>
                <p className="mt-1 text-2xl font-semibold">{profile.warnings.length}</p>
              </div>
            </div>
            <WarningList warnings={profile.warnings} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
