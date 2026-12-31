import AuthShell from "../../components/account/AuthShell";
import AuthForm from "../../components/account/AuthForm";
export const metadata = { title: "Quên mật khẩu · Siteatlas" };
export default function Page() {
  return <AuthShell><AuthForm mode="forgot" /></AuthShell>;
}
