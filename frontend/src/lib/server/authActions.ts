import { fail } from "@sveltejs/kit";
import { authApi } from "$lib/api";

export async function resendVerificationAction<
  TExtra extends Record<string, unknown> = Record<string, never>,
>(
  { request, fetch }: { request: Request; fetch: typeof globalThis.fetch },
  options: { extra?: TExtra; includeNext?: boolean } = {},
) {
  const formData = await request.formData();
  const email = String(formData.get("email") || "").trim();
  const next = options.includeNext
    ? String(formData.get("next") || "").trim()
    : undefined;
  const extra = (options.extra ?? {}) as TExtra;

  if (!email) {
    return fail(400, {
      ...extra,
      ...(options.includeNext ? { next } : {}),
      error: "Enter your email first",
    });
  }

  try {
    await authApi.resendVerification(email, fetch);
    return {
      ...extra,
      ...(options.includeNext ? { next } : {}),
      resent: true as const,
      email,
    };
  } catch {
    return fail(400, {
      ...extra,
      ...(options.includeNext ? { next } : {}),
      error: "Could not resend verification email",
      email,
    });
  }
}
