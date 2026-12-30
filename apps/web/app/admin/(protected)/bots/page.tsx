import PageHeader from "../../../../components/admin/PageHeader";
import BotsPanel from "../../../../components/admin/BotsPanel";
export const metadata = { title: "Trình duyệt · Siteatlas Admin" };
export default function BotsPage() {
  return (
    <>
      <PageHeader kicker="Cài đặt" title="Trình duyệt" subtitle="Các Chrome đang mở extension. Chọn máy nào chạy bot để điều khiển từ xa bằng một máy khác." />
      <BotsPanel />
    </>
  );
}
