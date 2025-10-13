// src/server/email/sendInvite.ts
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

type SendArgs = {
  to: string;
  token: string;
  hospitalName: string;
  locale?: string; // e.g. "en" | "cn"
};

export async function sendInviteEmail({
  to,
  token,
  hospitalName,
  locale = "en",
}: SendArgs) {
  if (!process.env.RESEND_API_KEY) {
    console.error("[email] RESEND_API_KEY is missing");
    return { ok: false, error: "missing_api_key" } as const;
  }

  // Prefer server-only APP_URL, fall back to NEXT_PUBLIC_APP_URL, then localhost
  const baseUrl =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";

  const inviteUrl = `${baseUrl}/${locale}/accept-invite?token=${encodeURIComponent(
    token
  )}`;

  // In production set MAIL_FROM to a verified domain sender like:
  // MAIL_FROM="MediPlan <noreply@yourdomain.com>"
  // For local/dev, Resend allows using onboarding@resend.dev
  const from = process.env.MAIL_FROM || "MediPlan <onboarding@resend.dev>";

  const subject =
    locale === "cn"
      ? `邀请加入 ${hospitalName}`
      : `You're invited to ${hospitalName}`;

  const html = `
    <div style="font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif;line-height:1.5">
      <h2 style="margin:0 0 12px">${subject}</h2>
      <p style="margin:0 0 16px">
        ${locale === "cn" ? "点击下方按钮设置密码以激活您的账号。" : "Click the button below to set your password and activate your account."}
      </p>
      <p style="margin:24px 0">
        <a href="${inviteUrl}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#111;color:#fff;text-decoration:none">
          ${locale === "cn" ? "设置密码" : "Set password"}
        </a>
      </p>
      <p style="margin:16px 0;color:#555">
        ${locale === "cn" ? "链接 7 天后失效。若您未请求该邀请，请忽略本邮件。" : "This link expires in 7 days. If you didn’t request this, you can ignore this email."}
      </p>
      <p style="margin:16px 0;color:#555">
        ${locale === "cn" ? "若按钮无法点击，请复制粘贴此链接：" : "If the button doesn’t work, copy and paste this link:"}<br/>
        <a href="${inviteUrl}">${inviteUrl}</a>
      </p>
    </div>
  `;

  try {
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
    });

    if (error) {
      console.error("[email] Resend error:", error);
      return {
        ok: false,
        error: "resend_error",
        detail: error.message,
      } as const;
    }
    return { ok: true, id: data?.id } as const;
  } catch (e) {
    console.error("[email] exception:", e);
    return {
      ok: false,
      error: "exception",
      detail: e instanceof Error ? e.message : String(e),
    } as const;
  }
}
