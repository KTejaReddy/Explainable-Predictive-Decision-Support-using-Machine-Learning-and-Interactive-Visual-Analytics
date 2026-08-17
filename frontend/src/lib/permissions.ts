export interface NavItem {
  label: string;
  path: string;
  icon: string;
  permission?: string;
}

export const NAV: NavItem[] = [
  { label: "Executive Dashboard", path: "/", icon: "layout-dashboard", permission: "analytics.view" },
  { label: "Datasets", path: "/datasets", icon: "database", permission: "datasets.view" },
  { label: "Feature Engineering", path: "/features", icon: "wand", permission: "features.run" },
  { label: "Model Training", path: "/training", icon: "cpu", permission: "models.train" },
  { label: "Model Registry", path: "/registry", icon: "boxes", permission: "models.view" },
  { label: "Prediction Center", path: "/predict", icon: "sparkles", permission: "predict.run" },
  { label: "Explainable AI", path: "/explain", icon: "eye", permission: "explain.view" },
  { label: "Scenario Simulator", path: "/scenarios", icon: "sliders", permission: "scenarios.run" },
  { label: "Visual Analytics", path: "/analytics", icon: "chart-scatter", permission: "analytics.view" },
  { label: "Reports", path: "/reports", icon: "file-text", permission: "reports.run" },
  { label: "AI Assistant", path: "/assistant", icon: "bot", permission: "ai.chat" },
  { label: "AI Integrations", path: "/integrations", icon: "plug", permission: "ai.manage" },
  { label: "Admin Panel", path: "/admin", icon: "shield", permission: "admin.users" },
  { label: "Settings", path: "/settings", icon: "settings", permission: "datasets.view" },
];

export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  data_scientist: "Data Scientist",
  business_analyst: "Business Analyst",
  executive: "Executive",
};

export const ROLE_COLORS: Record<string, string> = {
  admin: "bg-coral/15 text-coral",
  data_scientist: "bg-sky2/15 text-sky2",
  business_analyst: "bg-accent/15 text-accent-400",
  executive: "bg-mint/15 text-mint",
};

export function navFor(permissions: string[]): NavItem[] {
  return NAV.filter((n) => !n.permission || permissions.includes(n.permission));
}
