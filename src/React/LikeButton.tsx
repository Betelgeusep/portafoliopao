import { useState, useEffect } from "react";
import { doc, onSnapshot, updateDoc, increment } from "firebase/firestore";
import { db } from "../firebase";

const KEYFRAMES = `
  @keyframes comet-fly {
    0%   { transform: translateX(110px) scaleX(0.4); opacity: 0; }
    12%  { transform: translateX(70px)  scaleX(1);   opacity: 1; }
    80%  { transform: translateX(-20px) scaleX(0.8); opacity: 0.3; }
    100% { transform: translateX(-80px) scaleX(0.3); opacity: 0; }
  }
  @keyframes star-pop {
    0%   { transform: scale(1);    filter: drop-shadow(0 0 0px rgba(255,255,255,0)); }
    35%  { transform: scale(1.55); filter: drop-shadow(0 0 8px rgba(255,255,255,1)); }
    65%  { transform: scale(0.92); filter: drop-shadow(0 0 4px rgba(255,255,255,0.6)); }
    100% { transform: scale(1);    filter: drop-shadow(0 0 6px rgba(255,255,255,0.4)); }
  }
  @keyframes trail-fade {
    0%   { opacity: 0.8; transform: scaleX(1); }
    100% { opacity: 0;   transform: scaleX(0); }
  }
  @keyframes sp0 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(-13px,-15px)scale(1)} 100%{opacity:0;transform:translate(-20px,-24px)scale(0)} }
  @keyframes sp1 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(13px,-15px)scale(1)} 100%{opacity:0;transform:translate(20px,-24px)scale(0)} }
  @keyframes sp2 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(-16px,5px)scale(1)}  100%{opacity:0;transform:translate(-25px,9px)scale(0)}  }
  @keyframes sp3 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(16px,5px)scale(1)}  100%{opacity:0;transform:translate(25px,9px)scale(0)}  }
  @keyframes sp4 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(0,-20px)scale(1)}   100%{opacity:0;transform:translate(0,-30px)scale(0)}  }
  @keyframes sp5 { 0%{opacity:0;transform:translate(0,0)scale(0)} 50%{opacity:1;transform:translate(0,18px)scale(1)}    100%{opacity:0;transform:translate(0,26px)scale(0)}  }
`;

const SPARKLES = [
  { anim: "sp0", size: 2.5, color: "#ffffff" },
  { anim: "sp1", size: 2,   color: "rgba(255,255,255,0.85)" },
  { anim: "sp2", size: 2,   color: "rgba(255,255,255,0.9)" },
  { anim: "sp3", size: 2.5, color: "#ffffff" },
  { anim: "sp4", size: 3,   color: "#ffffff" },
  { anim: "sp5", size: 2,   color: "rgba(255,255,255,0.7)" },
];

export default function LikeButton() {
  const [likes, setLikes]         = useState(0);
  const [isLiked, setIsLiked]     = useState(false);
  const [isClient, setIsClient]   = useState(false);
  const [shooting, setShooting]   = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    setIsClient(true);
    const stored = localStorage.getItem("websiteIsLiked");
    if (stored) setIsLiked(stored === "true");

    const ref = doc(db, "likes", "counter");
    const unsub = onSnapshot(ref, (snap) => {
      if (snap.exists()) setLikes(Math.max(0, snap.data().likes));
    });
    return () => unsub();
  }, []);

  const handleLike = async () => {
    if (isProcessing || isLiked) return;
    const prev = likes;
    setLikes((l) => l + 1);
    setIsLiked(true);
    setShooting(true);
    localStorage.setItem("websiteIsLiked", "true");
    setTimeout(() => setShooting(false), 900);

    try {
      setIsProcessing(true);
      await updateDoc(doc(db, "likes", "counter"), { likes: increment(1) });
    } catch {
      setLikes(prev);
      setIsLiked(false);
      localStorage.removeItem("websiteIsLiked");
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isClient) return null;

  return (
    <>
      <style>{KEYFRAMES}</style>

      <button
        onClick={handleLike}
        disabled={isLiked || isProcessing}
        title={isLiked ? "Already starred!" : "Leave a star"}
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "7px 18px 7px 14px",
          borderRadius: 999,
          border: `1.5px solid ${isLiked ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)"}`,
          background: isLiked ? "rgba(255,255,255,0.04)" : "transparent",
          cursor: isLiked ? "default" : "pointer",
          overflow: "hidden",
          transition: "border-color 0.4s, background 0.4s",
          userSelect: "none",
        }}
      >
        {/* ── Comet streak ──────────────────────────────── */}
        {shooting && (
          <span
            aria-hidden
            style={{
              position: "absolute",
              top: "50%",
              right: 0,
              width: 72,
              height: 1.5,
              marginTop: -0.75,
              borderRadius: 2,
              background: "linear-gradient(to left, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.4) 40%, transparent 100%)",
              animation: "comet-fly 0.75s cubic-bezier(0.25,0,0.5,1) forwards",
              pointerEvents: "none",
            }}
          />
        )}

        {/* ── Star icon + sparkles ───────────────────────── */}
        <span style={{ position: "relative", display: "flex", alignItems: "center" }}>

          {/* Sparkle particles */}
          {shooting && SPARKLES.map((s, i) => (
            <span
              key={i}
              aria-hidden
              style={{
                position: "absolute",
                top: "50%",
                left: "50%",
                width: s.size,
                height: s.size,
                marginTop: -s.size / 2,
                marginLeft: -s.size / 2,
                borderRadius: "50%",
                background: s.color,
                animation: `${s.anim} 0.75s ease-out forwards`,
                pointerEvents: "none",
              }}
            />
          ))}

          {/* The star SVG */}
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            style={{
              display: "block",
              fill: isLiked ? "white" : "none",
              stroke: "white",
              strokeWidth: isLiked ? 0 : 1.5,
              strokeLinejoin: "round" as const,
              opacity: isLiked ? 1 : 0.45,
              transition: "opacity 0.3s, fill 0.3s",
              animation: shooting ? "star-pop 0.6s ease-out forwards" : "none",
            }}
          >
            <polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" />
          </svg>
        </span>

        {/* ── Count ──────────────────────────────────────── */}
        <span
          style={{
            fontSize: 13,
            fontWeight: 500,
            lineHeight: 1,
            color: isLiked ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)",
            transition: "color 0.3s",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {likes}
        </span>
      </button>
    </>
  );
}
