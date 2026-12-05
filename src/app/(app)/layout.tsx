import { Boot } from "@/components/shell/boot";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Boot>{children}</Boot>;
}
