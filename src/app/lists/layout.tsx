import { ListsFrame } from "@/components/lists-frame";

// Wraps the Lists screen and every list's own page in a box sized to the part
// of the screen you can see (lists-frame.tsx), so the iPhone keyboard can't
// push the header off the top or float the tab bar up. It stays on screen
// while you move between them, so its toast can still offer "Deleted
// Groceries · Undo" after you've left the deleted list's page.
export default function ListsLayout({ children }: LayoutProps<"/lists">) {
  return <ListsFrame>{children}</ListsFrame>;
}
