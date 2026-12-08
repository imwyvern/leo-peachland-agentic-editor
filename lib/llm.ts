import type { ChatMessage } from "./types";

export function modelConfig(): { configured: boolean; model: string; baseUrl: string } {
  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  return { configured: Boolean(process.env.OPENAI_API_KEY), model, baseUrl };
}

export async function chatComplete(messages: ChatMessage[], temperature = 0.8): Promise<{ text: string; model: string }> {
  const { configured, model, baseUrl } = modelConfig();
  if (!configured) throw new Error("没有配置 OPENAI_API_KEY。");
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, messages, temperature }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`模型请求失败（${response.status}）：${body.slice(0, 280)}`);
  }
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = json.choices?.[0]?.message?.content;
  if (!text || !text.trim()) throw new Error("模型没有返回对白。");
  return { text: text.trim(), model };
}
