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
      ? `邀请您加入 ${hospitalName} 的 MediPlan 团队`
      : `You're invited to join ${hospitalName} on MediPlan`;

  const html = `
  <div style="font-family:system-ui,Segoe UI,Roboto,Helvetica,Arial,sans-serif;line-height:1.6;color:#111;">
    ${
      locale === "cn"
        ? `
        <h2 style="margin:0 0 12px">邀请您加入美迪班 🎉</h2>
        <p style="margin:0 0 16px">
          您已被邀请加入 <strong>${hospitalName}</strong> 的 <strong>美迪班</strong> 团队——一个为现代医疗团队打造的智能排班平台。
        </p>
        <p style="margin:0 0 16px">
          请点击下方按钮设置密码以激活您的账户：
        </p>
        <p style="margin:24px 0;">
          <a href="${inviteUrl}" style="display:inline-block;padding:10px 20px;border-radius:6px;background:#000000;color:#ffffff;text-decoration:none;font-weight:500;">
            设置密码
          </a>
        </p>
        <p style="margin:16px 0;color:#555;">
          此链接将在 7 天后失效。若您未预期收到此邀请，请忽略本邮件。
        </p>
        <p style="margin:16px 0;color:#555;">
          若按钮无法点击，请复制并粘贴以下链接到浏览器：<br/>
          <a href="${inviteUrl}" style="color:#000000;">${inviteUrl}</a>
        </p>
      `
        : `
        <h2 style="margin:0 0 12px">You're Invited to Join MediPlan 🎉</h2>
        <p style="margin:0 0 16px;">
          You’ve been invited to join <strong>${hospitalName}</strong> on <strong>MediPlan</strong> — the smart scheduling platform for modern healthcare teams.
        </p>
        <p style="margin:0 0 16px;">
          Click the button below to set your password and activate your account:
        </p>
        <p style="margin:24px 0;">
          <a href="${inviteUrl}" style="display:inline-block;padding:10px 20px;border-radius:6px;background:#000000;color:#ffffff;text-decoration:none;font-weight:500;">
            Set Password
          </a>
        </p>
        <p style="margin:16px 0;color:#555;">
          This link will expire in 7 days. If you were not expecting this invitation, please ignore this email.
        </p>
        <p style="margin:16px 0;color:#555;">
          If the button doesn’t work, copy and paste this link into your browser:<br/>
          <a href="${inviteUrl}" style="color:#000000;">${inviteUrl}</a>
        </p>
      `
    }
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
