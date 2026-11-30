export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function appUrl(path = ""): string {
  return (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "") + path;
}

export function emailButton(label: string, url: string): string {
  return `<a href="${escapeHtml(url)}" style="display:inline-block;background-color:#141414;color:#fff;text-decoration:none;border-radius:6px;padding:11px 18px;font-size:15px;font-weight:600;">${escapeHtml(label)}</a>`;
}

export function emailLayout(title: string, rows: string, width: number, framed = true, footer = ""): string {
  const background = framed ? "#f7f7f7" : "#ffffff";
  const frame = framed ? "border:1px solid #e5e5e5;border-radius:10px;" : "";
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:${background};color:#141414;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" bgcolor="${background}">
<tr><td align="center" style="padding:24px 12px;">
  <a href="${escapeHtml(appUrl())}" style="display:inline-block;margin-bottom:20px;color:#141414;">
    <img src="${escapeHtml(appUrl("/hold-my-mail-stamp.png"))}" alt="Hold My Mail" width="64" height="64" decoding="async" style="display:block;height:auto;border:0;">
  </a>
  <table width="${width}" cellpadding="0" cellspacing="0" role="presentation" bgcolor="#ffffff" style="width:100%;max-width:${width}px;${frame}text-align:left;">
    ${rows}
  </table>
  ${footer}
</td></tr></table>
</body></html>`;
}

export function accountEmail(title: string, message: string, label: string, url: string, notice: string, links: ReadonlyArray<{ label: string; url: string }> = []): string {
  return emailLayout(title, `<tr><td style="padding:28px;">
    <h1 style="margin:0;font-size:26px;line-height:1.2;letter-spacing:-0.025em;">${escapeHtml(title)}</h1>
    <p style="margin:12px 0 22px;color:#525252;line-height:1.55;">${escapeHtml(message)}</p>
    ${emailButton(label, url)}
    <p style="margin:24px 0 4px;font-size:14px;color:#525252;">You can also open this link in your browser.</p>
    <a href="${escapeHtml(url)}" style="font-size:14px;color:#141414;word-break:break-all;">${escapeHtml(url)}</a>
    <p style="border-top:1px solid #e5e5e5;padding-top:16px;margin:20px 0 0;font-size:13px;line-height:1.5;color:#525252;">${escapeHtml(notice)}</p>
    ${links.length ? `<p style="font-size:14px;">${links.map(link => `<a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a>`).join(" · ")}</p>` : ""}
  </td></tr>`, 440);
}
