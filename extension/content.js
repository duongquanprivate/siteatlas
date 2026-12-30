// Chạy trên trang admin Siteatlas: cho trang biết trình duyệt này là bot nào, để admin hiện "Máy này" và chạy ngay không cần gửi lệnh từ xa.
const publish = (id) => { if (id) document.documentElement.dataset.siteatlasBot = id; };
chrome.storage.local.get("botId").then((r) => publish(r.botId));
chrome.storage.onChanged.addListener((c) => { if (c.botId?.newValue) publish(c.botId.newValue); });
