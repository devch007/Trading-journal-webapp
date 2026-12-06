import React from "react";
import { ThemeToggle } from "../components/ThemeToggle";
import { PageHeader } from "../components/futures/ui";

interface TopBarProps {
  title?: string;
  subtitle?: string;
  showAccountSelector?: boolean;
  showSearch?: boolean;
  actionButton?: React.ReactNode;
}

/** Older pages call this; it renders the shared page header */
export function TopBar({ title = "Dashboard", subtitle, actionButton }: TopBarProps) {
  return (
    <PageHeader title={title} sub={subtitle}>
      {actionButton}
      <div className="hidden md:block"><ThemeToggle /></div>
    </PageHeader>
  );
}
