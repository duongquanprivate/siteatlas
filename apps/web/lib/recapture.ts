/** URL mở tab mới để extension tự chụp lại từng section và cập nhật đúng trang này. */
export const recaptureUrl = (p: { id: number; url: string }) => `${p.url.split("#")[0]}#siteatlas-recapture=${p.id}`;
