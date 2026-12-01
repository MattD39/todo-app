import { ToastProvider } from "@/components/toast";

// Wraps the Lists screen and every list's own page. It stays on screen while
// you move between them, so its toast can still offer "Deleted Groceries ·
// Undo" after you've left the deleted list's page.
export default function ListsLayout({ children }: LayoutProps<"/lists">) {
  return <ToastProvider>{children}</ToastProvider>;
}
