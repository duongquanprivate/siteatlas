import { STATUS_LABEL } from "../../lib/format";
/** Nhãn trạng thái có chấm màu. */
export default function Status({ value, title }: { value: string; title?: string }) {
  return <span className={`adm-status s-${value}`} title={title}><i />{STATUS_LABEL[value] ?? value}</span>;
}
