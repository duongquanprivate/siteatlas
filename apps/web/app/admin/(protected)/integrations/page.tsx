import { createSessionClient } from "../../../../lib/supabase-server";
import { getIntegration } from "../../../../lib/mobbin";
import { fmtDate } from "../../../../lib/format";
import { disconnectMobbin } from "../../integrations-actions";
import { disconnectSiteinspire } from "../../automation-actions";
import { getIntegration as getSiteinspire } from "../../../../lib/siteinspire";
import MobbinTest from "../../../../components/MobbinTest";
import PageHeader from "../../../../components/admin/PageHeader";

export const metadata = { title: "Kết nối · Siteatlas Admin" };

const UPCOMING = [
  { name: "Chrome extension", desc: "Chụp và crawl ngay trên trình duyệt. Tải và xem hướng dẫn cài ở mục Chrome extension.", mark: "Ex", tone: "neutral" },
  { name: "AI (Gemini, OpenAI, DeepSeek)", desc: "Chọn model và nhập API key ở Cài đặt AI. Simulator trên máy bot vẫn dùng GEMINI_API_KEY trong .env.", mark: "AI", tone: "blue" },
];

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const sp = await searchParams;
  const db = await createSessionClient();
  const m = await getIntegration(db);
  const connected = Boolean(m?.access_token);
  const si = await getSiteinspire(db).catch(() => null);
  const siConnected = Boolean(si?.access_token || si?.refresh_token);

  return (
    <>
      <PageHeader kicker="Cài đặt" title="Kết nối" subtitle="Dịch vụ bên ngoài Siteatlas dùng để lấy dữ liệu và tham khảo giao diện." />
      {sp.connected && <p className="adm-alert ok">Đã kết nối {sp.connected === "siteinspire" ? "Siteinspire" : "Mobbin"}.</p>}
      {sp.error && <p className="adm-alert err">Kết nối thất bại: {sp.error}</p>}

      <h2 className="adm-h2">Đang dùng trên web</h2>
      <section className="adm-panel flush">
        <div className="adm-integ">
          <span className="adm-integ-logo dark">M</span>
          <div className="grow">
            <div className="adm-integ-title"><b>Mobbin MCP</b><span className="adm-chip">Tham khảo UI</span></div>
            <p className="muted">Tìm màn hình và flow mẫu từ thư viện Mobbin bằng tài khoản của bạn.</p>
            {connected && (
              <p className="adm-integ-meta">
                {m!.account?.email ?? m!.account?.name ?? "Tài khoản Mobbin"} · kết nối {fmtDate(m!.connected_at)} · token {m!.refresh_token ? "tự làm mới" : `hết hạn ${fmtDate(m!.expires_at)}`}
              </p>
            )}
          </div>
          <div className="adm-integ-side">
            <span className={`adm-status ${connected ? "s-done" : "s-pending"}`}><i />{connected ? "Đã kết nối" : "Chưa kết nối"}</span>
            <div className="adm-actions">
              {connected && <form action={disconnectMobbin}><button className="adm-btn">Ngắt</button></form>}
              {/* Route handler chuyển hướng sang Mobbin: dùng <a> để trình duyệt đi theo redirect */}
              <a className={`adm-btn ${connected ? "" : "primary"}`} href="/api/oauth/mobbin/start">{connected ? "Kết nối lại" : "Kết nối"}</a>
            </div>
          </div>
        </div>
        {connected && <div className="adm-integ-extra"><MobbinTest /></div>}
      </section>

      <section className="adm-panel flush">
        <div className="adm-integ">
          <span className="adm-integ-logo neutral">Si</span>
          <div className="grow">
            <div className="adm-integ-title"><b>Siteinspire MCP</b><span className="adm-chip">Nguồn website mới</span></div>
            <p className="muted">Lấy danh sách website mới để đưa vào hàng đợi quét (Website → Tự động hoá).</p>
            {siConnected && <p className="adm-integ-meta">{si!.account?.email ?? si!.account?.name ?? "Tài khoản Siteinspire"} · kết nối {fmtDate(si!.connected_at)} · token tự làm mới</p>}
          </div>
          <div className="adm-integ-side">
            <span className={`adm-status ${siConnected ? "s-done" : "s-pending"}`}><i />{siConnected ? "Đã kết nối" : "Chưa kết nối"}</span>
            <div className="adm-actions">
              {siConnected && <form action={disconnectSiteinspire}><button className="adm-btn">Ngắt</button></form>}
              <a className={`adm-btn ${siConnected ? "" : "primary"}`} href="/api/oauth/siteinspire/start">{siConnected ? "Kết nối lại" : "Kết nối"}</a>
            </div>
          </div>
        </div>
      </section>
      <h2 className="adm-h2">Cấu hình trên máy chạy bot</h2>
      <section className="adm-panel flush">
        {UPCOMING.map((u) => (
          <div key={u.name} className="adm-integ">
            <span className={`adm-integ-logo ${u.tone}`}>{u.mark}</span>
            <div className="grow"><div className="adm-integ-title"><b>{u.name}</b></div><p className="muted">{u.desc}</p></div>
            <div className="adm-integ-side"><span className="adm-status s-neutral"><i />Ngoài web</span></div>
          </div>
        ))}
      </section>
    </>
  );
}
