"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Lọc theo loại trang, đổi là áp dụng ngay. */
export default function TypeFilter({ value, options }: { value: string; options: [string, string][] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <select className="adm-select" value={value} aria-label="Lọc loại trang"
      onChange={(e) => {
        const next = new URLSearchParams(sp.toString());
        if (e.target.value) next.set("type", e.target.value); else next.delete("type");
        next.delete("page");
        router.push(`${path}?${next}`);
      }}>
      <option value="">Mọi loại trang</option>
      <option value="none">Chưa phân loại</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
