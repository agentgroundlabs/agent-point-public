// No model and no OpenClaw gateway dependency. Token exists only in environment.
export async function notifyOwner(text: string) {
  const token = process.env.POINT_ALERT_BOT_TOKEN;
  const chat = process.env.POINT_ALERT_CHAT_ID;
  if (!token || !chat) throw new Error("alert_route_not_configured");
  let response: Response;
  try { response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(10_000) }); }
  catch { throw new Error("alert_transport_failed"); }
  if (!response.ok || !(await response.json()).ok) throw new Error("alert_delivery_failed");
}
