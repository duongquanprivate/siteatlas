import { createSessionClient } from "../../../../lib/supabase-server";
import { loadAiSettings } from "../../../../lib/ai";
import { AI_PROVIDERS } from "../../../../lib/ai-models";
import PageHeader from "../../../../components/admin/PageHeader";
import AiSettingsForm, { type KeyInfo } from "../../../../components/admin/AiSettingsForm";
export const metadata = { title: "Cài đặt AI · Siteatlas Admin" };
const ENV: Record<string, string> = { gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY", deepseek: "DEEPSEEK_API_KEY" };
export default async function AiPage() {
  const db = await createSessionClient();
  const s = await loadAiSettings(db);
  const keys = Object.fromEntries(AI_PROVIDERS.map((p) => {
    const k = s.keys[p];
    return [p, { saved: Boolean(k), hint: k ? `…${k.slice(-4)}` : "", env: Boolean(process.env[ENV[p]]) } satisfies KeyInfo];
  })) as Record<(typeof AI_PROVIDERS)[number], KeyInfo>;
  return (
    <>
      <PageHeader kicker="Cài đặt" title="Cài đặt AI" subtitle="Chọn nhà cung cấp, model rẻ và nhập API key. AI phân tích section, website, giọng văn và kiểm tra ảnh đều dùng cài đặt này." />
      <AiSettingsForm initial={{ provider: s.provider, fallback: s.fallback ?? "", models: s.models }} keys={keys} />
    </>
  );
}
