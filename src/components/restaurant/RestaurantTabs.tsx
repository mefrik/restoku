import { Paper, Tab, Tabs } from "@mui/material";

interface RestaurantTabsProps<T extends string | number> {
  value: T;
  onChange: (value: T) => void;
  tabs: { value: T; label: string }[];
  ariaLabel?: string;
}

export default function RestaurantTabs<T extends string | number>({
  value,
  onChange,
  tabs,
  ariaLabel = "Navigasi bagian",
}: RestaurantTabsProps<T>) {
  return (
    <Paper elevation={0} sx={{ display: "inline-flex", maxWidth: "100%", p: .6, borderRadius: 3, bgcolor: "#f2eee9", border: "1px solid #e9e1d8" }}>
      <Tabs
        value={value}
        onChange={(_, nextValue) => onChange(nextValue as T)}
        variant="scrollable"
        scrollButtons="auto"
        aria-label={ariaLabel}
        sx={{ minHeight: 42, "& .MuiTabs-indicator": { display: "none" }, "& .MuiTabs-flexContainer": { gap: .5 } }}
      >
        {tabs.map((tab) => (
          <Tab
            key={String(tab.value)}
            value={tab.value}
            disableRipple
            label={tab.label}
            sx={{ minHeight: 42, minWidth: 100, px: 2, borderRadius: 2.3, textTransform: "none", fontWeight: 750, color: "#766a5e", "&.Mui-selected": { color: "#713b16", bgcolor: "#fff", boxShadow: "0 2px 8px rgba(54,40,26,.10)" } }}
          />
        ))}
      </Tabs>
    </Paper>
  );
}
