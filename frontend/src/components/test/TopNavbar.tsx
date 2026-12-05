import { memo } from "react";
import { Link, useLocation } from "react-router-dom";
import { Settings, User, Bell } from "lucide-react";

const NAV_ITEMS = [
  { path: "/", label: "Test" },
  { path: "/learn", label: "Learn" },
  { path: "/practice", label: "Practice" },
  { path: "/leaderboard", label: "Leaderboard" },
  { path: "/stats", label: "Progress" },
];

function TopNavbarInner() {
  const location = useLocation();

  return (
    <nav className="test-nav">
      <div className="test-nav-left">
        <div className="test-nav-logo">T</div>
        <span className="test-nav-name">TypeForge</span>
      </div>

      <div className="test-nav-links">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`test-nav-link${location.pathname === item.path ? " active" : ""}`}
          >
            {item.label}
          </Link>
        ))}
      </div>

      <div className="test-nav-right">
        <button className="test-nav-icon" title="Notifications">
          <Bell size={16} />
        </button>
        <button className="test-nav-icon" title="Settings">
          <Settings size={16} />
        </button>
        <Link to="/profile/me" className="test-nav-icon" title="Profile">
          <User size={16} />
        </Link>
      </div>
    </nav>
  );
}

const TopNavbar = memo(TopNavbarInner);
export default TopNavbar;
