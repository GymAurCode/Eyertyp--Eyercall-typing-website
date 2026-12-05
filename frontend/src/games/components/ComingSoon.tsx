import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Lock } from "lucide-react";

export default function ComingSoon() {
  const navigate = useNavigate();
  const { gameId } = useParams<{ gameId: string }>();

  return (
    <div className="coming-soon">
      <div className="coming-soon-content">
        <div className="coming-soon-icon">
          <Lock size={36} />
        </div>
        <h2 className="coming-soon-title">Coming Soon</h2>
        <p className="coming-soon-description">
          {gameId
            ? `This game is under development. Check back later!`
            : `This game is under development. Check back later!`}
        </p>
        <button
          onClick={() => navigate("/games")}
          className="coming-soon-btn"
        >
          <ArrowLeft size={15} />
          Back to Games
        </button>
      </div>
    </div>
  );
}
