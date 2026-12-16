import { FounderGate } from "./founder";
import "@fontsource-variable/inter";
import "./style.css";
import "./crm.css";
import "./chat.css";
export const metadata = {
  title: "ElectronicBit · Founder workspace",
  description: "Weekly progress and mentor review",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <FounderGate>{children}</FounderGate>
      </body>
    </html>
  );
}
