import { AuthCard } from "@/components/auth/auth-card";
import { ResetForm } from "@/components/auth/reset-form";

export const metadata = { title: "Choose a new password · Data Doctor AI" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthCard
      title="Choose a new password"
      description="Your reset link can only be used once."
    >
      <ResetForm token={params.token ?? ""} />
    </AuthCard>
  );
}
