import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { authApi, billingApi } from "$lib/api";

export const load: PageServerLoad = async ({ fetch, url, cookies }) => {
  const checkout = url.searchParams.get("checkout");
  const email = cookies.get("signup_email");
  if (checkout === "complete" || checkout === "canceled") {
    const resume = cookies.get("signup_checkout");
    return {
      email,
      checkout,
      resume:
        checkout === "canceled" &&
        resume?.startsWith("https://checkout.stripe.com/")
          ? resume
          : null,
    };
  }
  const pricing = await billingApi.getPlans(fetch).catch(() => ({
    configured: false,
    trialDays: 14,
    plans: { monthly: null, yearly: null },
  }));
  return { pricing };
};

export const actions: Actions = {
  register: async ({ request, cookies, fetch }) => {
    const formData = await request.formData();
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim();
    const username = String(formData.get("username") || "").trim();
    const password = String(formData.get("password") || "");

    if (!email || !username || !password) {
      return fail(400, {
        error: "Username, email, and password are required",
        name,
        email,
        username,
      });
    }

    const interval = formData.get("interval");
    if (interval !== null && interval !== "month" && interval !== "year") {
      return fail(400, { error: "Choose an available plan", name, email, username });
    }
    let checkoutUrl: string | undefined;
    try {
      const account = await authApi.register(
        email,
        password,
        username,
        interval ?? undefined,
        fetch,
        name || undefined,
      );
      checkoutUrl = account.checkoutUrl;
      if (!checkoutUrl) {
        return {
          registered: true,
          checkoutUnavailable: account.checkoutUnavailable,
          email,
        };
      }
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : "Registration failed",
        name,
        email,
        username,
      });
    }
    const options = {
      path: "/auth/register",
      httpOnly: true,
      sameSite: "lax" as const,
      maxAge: 86400,
    };
    cookies.set("signup_email", email, options);
    cookies.set("signup_checkout", checkoutUrl, options);
    redirect(303, checkoutUrl);
  },
  resendVerification: async ({ request, fetch }) => {
    const formData = await request.formData();
    const email = String(formData.get("email") || "").trim();

    if (!email) {
      return fail(400, {
        error: "Enter your email first",
      });
    }

    try {
      await authApi.resendVerification(email, fetch);
      return {
        registered: true,
        resent: true,
        email,
      };
    } catch {
      return fail(400, {
        error: "Could not resend verification email",
        registered: true,
        email,
      });
    }
  },
};
