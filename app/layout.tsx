import "./style.css";
export const metadata = {
  title: "SkillBoost · Learning workspace",
  description:
    "Build a daily learning habit with practical cards, study plans and mock interviews.",
  manifest: "/app.webmanifest",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
