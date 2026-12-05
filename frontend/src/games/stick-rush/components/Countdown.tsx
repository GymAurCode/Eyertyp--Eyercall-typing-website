import { useEffect, useState } from "react";

interface CountdownProps {
  onComplete: () => void;
}

export function Countdown({ onComplete }: CountdownProps) {
  const [count, setCount] = useState(3);

  useEffect(() => {
    if (count <= 0) {
      onComplete();
      return;
    }
    const timer = setTimeout(() => setCount((c) => c - 1), 800);
    return () => clearTimeout(timer);
  }, [count, onComplete]);

  if (count === 0) {
    return (
      <div className="sr-countdown-overlay">
        <div className="sr-countdown-text sr-countdown-go">GO!</div>
      </div>
    );
  }

  return (
    <div className="sr-countdown-overlay">
      <div className="sr-countdown-text">{count}</div>
    </div>
  );
}
