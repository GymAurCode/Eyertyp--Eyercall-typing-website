import type { ReactNode } from "react";

interface PublicLegalPageProps {
  title: string;
  intro: string;
  children: ReactNode;
}

export default function PublicLegalPage({
  title,
  intro,
  children,
}: PublicLegalPageProps) {
  return (
    <article className="public-page public-legal-page">
      <header className="public-legal-heading">
        <p className="public-eyebrow">EyerType policies</p>
        <h1 className="public-display">{title}</h1>
        <p className="public-lede">{intro}</p>
      </header>
      <div className="public-legal-content">{children}</div>
    </article>
  );
}
