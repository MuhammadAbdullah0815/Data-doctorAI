"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Monitor, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCurrentUser } from "@/hooks/use-auth";
import { api, getApiErrorMessage } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { formatDate } from "@/lib/utils";

interface SessionRow {
  id: number;
  created_at: string;
  expires_at: string;
  user_agent: string | null;
}

interface UsageRow {
  id: number;
  kind: string;
  quantity: number;
  detail: Record<string, unknown>;
  created_at: string;
}

export default function SettingsPage() {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: () => api<{ items: SessionRow[] }>("/auth/sessions"),
  });
  const usage = useQuery({
    queryKey: ["usage"],
    queryFn: () => api<{ totals: Record<string, number>; recent: UsageRow[] }>(
      "/settings/usage",
    ),
  });

  useEffect(() => {
    if (user) setName(user.name);
  }, [user]);

  const updateProfile = useMutation({
    mutationFn: () => api("/settings/profile", { method: "PATCH", body: { name } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.me });
      toast.success("Profile updated");
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const changePassword = useMutation({
    mutationFn: () =>
      api("/settings/password", {
        method: "POST",
        body: { current_password: currentPassword, new_password: newPassword },
      }),
    onSuccess: () => {
      toast.success("Password changed");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Manage your profile, password, sessions, and usage.
        </p>
      </div>

      <Tabs defaultValue="profile" className="max-w-3xl">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Password</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound className="h-4 w-4" />
                Profile
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Display name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={120}
                />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input value={user?.email ?? ""} disabled />
                <p className="text-[11px] text-muted-foreground">
                  Email changes are not available in this build.
                </p>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>Account created: {formatDate(user?.created_at)}</p>
              </div>
              <Button
                onClick={() => updateProfile.mutate()}
                disabled={!name.trim() || updateProfile.isPending}
              >
                {updateProfile.isPending ? <Loader2 className="animate-spin" /> : null}
                Save profile
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4" />
                Change password
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="current-password">Current password</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
              <Button
                onClick={() => {
                  if (newPassword.length < 8) {
                    toast.error("New password must be at least 8 characters.");
                    return;
                  }
                  if (newPassword !== confirmPassword) {
                    toast.error("Passwords do not match.");
                    return;
                  }
                  changePassword.mutate();
                }}
                disabled={!currentPassword || !newPassword || changePassword.isPending}
              >
                {changePassword.isPending ? <Loader2 className="animate-spin" /> : null}
                Change password
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Monitor className="h-4 w-4" />
                Active sessions
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sessions.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading sessions...</p>
              ) : sessions.data?.items.length ? (
                <div className="space-y-2">
                  {sessions.data.items.map((session) => (
                    <div key={session.id} className="rounded-xl border p-3">
                      <p className="text-sm font-medium">Session #{session.id}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {session.user_agent ?? "Unknown device"}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Created {formatDate(session.created_at)} · expires{" "}
                        {formatDate(session.expires_at)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No active sessions.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="usage">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {usage.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading usage...</p>
              ) : usage.data && Object.keys(usage.data.totals).length ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {Object.entries(usage.data.totals).map(([kind, total]) => (
                      <div key={kind} className="rounded-xl border bg-muted/30 p-4">
                        <p className="text-xs capitalize text-muted-foreground">
                          {kind.replace(/_/g, " ")}
                        </p>
                        <p className="mt-1 text-2xl font-semibold tabular-nums">{total}</p>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {usage.data.recent.slice(0, 10).map((row) => (
                      <div
                        key={row.id}
                        className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm"
                      >
                        <span className="capitalize">{row.kind.replace(/_/g, " ")}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.quantity} · {formatDate(row.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No usage recorded yet.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
