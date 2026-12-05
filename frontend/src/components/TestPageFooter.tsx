/**
 * The typing test keeps a footer, but only the provenance line. The normal
 * site footer's navigation and social surface would compete with the test.
 */
export default function TestPageFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="test-page-footer">
      <span>© {year} EyerType. All rights reserved.</span>
      <span>Powered by Uxhan Forge</span>
    </footer>
  );
}
