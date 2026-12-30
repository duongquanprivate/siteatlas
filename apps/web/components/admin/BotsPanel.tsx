"use client";
import { useState } from "react";
import Link from "next/link";
import { removeBot, renameBot } from "../../app/admin/bot-actions";
import { ago, isOnline, type Bot } from "../../lib/bots";
import Icon from "./Icon";
import { useBots } from "./useBots";
/** Các trình duyệt (Chrome có extension) đã kết nối: máy nào đang mở, đang rảnh hay đang quét gì. Cập nhật trực tiếp. */
export default function BotsPanel() {
  const { bots, local, now, refresh } = useBots();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sorted = [...bots].sort((a, b) => Number(isOnline(b, now)) - Number(isOnline(a, now)) || +new Date(b.last_seen) - +new Date(a.last_seen));
  const online = sorted.filter((b) => isOnline(b, now)).length;
  const save = async (b: Bot) => {
    const r = await renameBot(b.id, name);
    if (!r.ok) return setError(r.error ?? "Không đổi được tên");
    setEditing(null); setError(null); refresh();
  };
  const forget = async (b: Bot) => {
    if (!confirm(`Quên “${b.name}”? Nếu Chrome đó còn mở, nó sẽ tự xuất hiện lại.`)) return;
    const r = await removeBot(b.id);
    if (!r.ok) setError(r.error ?? "Không xoá được"); else refresh();
  };
  return (
    <>
      <p className="bots-sum"><b>{online}</b> trình duyệt trực tuyến · {sorted.length - online} offline</p>
      {error && <p className="adm-alert err">{error}</p>}
      {sorted.length === 0 ? (
        <div className="adm-emptybox">
          <b>Chưa có trình duyệt nào kết nối</b>
          <span>Cài extension Siteatlas Capture trên Chrome, đăng nhập bằng tài khoản admin. Trình duyệt sẽ tự xuất hiện ở đây.</span>
          <Link href="/admin/extension" className="adm-btn" style={{ marginTop: 12 }}>Cài extension</Link>
        </div>
      ) : (
        <ul className="bots">
          {sorted.map((b) => {
            const on = isOnline(b, now);
            const state = !on ? "off" : b.status === "busy" ? "busy" : "on";
            return (
              <li key={b.id} className={`bot ${state}`}>
                <div className="bot-head">
                  <span className="bot-state"><i />{state === "off" ? "Offline" : state === "busy" ? "Đang quét" : "Sẵn sàng"}</span>
                  {editing === b.id ? (
                    <form className="bot-edit" onSubmit={(e) => { e.preventDefault(); save(b); }}>
                      <input className="sv-input" value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} aria-label="Tên trình duyệt" />
                      <button type="submit" className="adm-btn sm primary">Lưu</button>
                      <button type="button" className="adm-btn sm" onClick={() => setEditing(null)}>Huỷ</button>
                    </form>
                  ) : (
                    <>
                      <b>{b.name}</b>
                      {b.id === local && <span className="adm-chip">Máy này</span>}
                      <span className="bot-actions">
                        <button type="button" className="adm-btn sm" onClick={() => { setEditing(b.id); setName(b.name); }}>Đổi tên</button>
                        <button type="button" className="adm-btn sm" onClick={() => forget(b)}><Icon name="trash" size={12} />Quên</button>
                      </span>
                    </>
                  )}
                </div>
                {on && b.status === "busy" && <p className="bot-task"><i />{b.task ?? "Đang quét"}{b.job_id ? <> · <Link href="/admin/sites">xem tiến độ</Link></> : null}</p>}
                <dl className="bot-meta">
                  <div><dt>Hệ điều hành</dt><dd>{b.platform ?? "—"}</dd></div>
                  <div><dt>Trình duyệt</dt><dd>{b.browser ?? "—"}</dd></div>
                  <div><dt>Extension</dt><dd>{b.version ? `v${b.version}` : "—"}</dd></div>
                  <div><dt>Múi giờ</dt><dd>{b.timezone ?? "—"}</dd></div>
                  <div><dt>Tài khoản</dt><dd>{b.email ?? "—"}</dd></div>
                  <div><dt>Thấy lần cuối</dt><dd>{on ? "đang mở" : ago(b.last_seen, now)}</dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      <section className="adm-panel bots-how">
        <h2 className="adm-h2">Điều khiển từ xa</h2>
        <ol className="adm-mini">
          <li>Trên mỗi máy muốn chạy bot: mở Chrome, cài extension Siteatlas Capture và đăng nhập tài khoản admin. Máy đó sẽ hiện ở đây khi Chrome đang mở.</li>
          <li>Ở trang <Link href="/admin/sites">Website</Link>, chọn <b>Chạy trên</b> máy mong muốn rồi bấm quét. Lệnh được gửi tới Chrome đó, nó tự mở tab và quét.</li>
          <li>Tiến độ, Tạm dừng, Dừng hẳn và Quét tiếp điều khiển được từ bất kỳ máy nào đang mở trang admin.</li>
        </ol>
        <p className="muted small">Máy tắt Chrome hoặc ngủ thì không nhận được lệnh. Mỗi bot chỉ chạy một lượt quét tại một thời điểm.</p>
      </section>
    </>
  );
}
