"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { api, ApiError } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import type { User } from "@/lib/types";

export function useCurrentUser() {
  return useQuery({
    queryKey: qk.me,
    queryFn: () => api<User>("/auth/me"),
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 1,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { email: string; password: string }) =>
      api<User>("/auth/login", { method: "POST", body: payload }),
    onSuccess: (user) => {
      queryClient.setQueryData(qk.me, user);
      queryClient.invalidateQueries();
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { email: string; password: string; name: string }) =>
      api<User>("/auth/register", { method: "POST", body: payload }),
    onSuccess: (user) => {
      queryClient.setQueryData(qk.me, user);
      queryClient.invalidateQueries();
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api<{ message: string }>("/auth/logout", { method: "POST" }),
    onSettled: () => {
      queryClient.clear();
      router.push("/login");
    },
  });
}
