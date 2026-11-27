import React, { useState } from "react";

const CategoryIcons: Record<string, React.ReactNode> = {
  "Human-Centered Security": (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-[var(--sec)] shrink-0 opacity-80">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 14H9V8h2v8zm4 0h-2V8h2v8z"/>
      <path d="M12 1L21 5V11C21 16.5228 17.0681 21.7397 12 23C6.93186 21.7397 3 16.5228 3 11V5L12 1ZM12 3.2L5 6.5V11C5 15.5477 8.06817 19.7811 12 21.0166C15.9318 19.7811 19 15.5477 19 11V6.5L12 3.2Z"/>
    </svg>
  ),
  "AI & Threat Research": (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-[var(--sec)] shrink-0 opacity-80">
      <path d="M17 2H20C21.1046 2 22 2.89543 22 4V8H20V4H17V2ZM4 2H7V4H4V8H2V4C2 2.89543 2.89543 2 4 2ZM20 16H22V20C22 21.1046 21.1046 22 20 22H17V20H20V16ZM4 20V16H2V20C2 21.1046 2.89543 22 4 22H7V20H4ZM13 7C13 6.44772 12.5523 6 12 6C11.4477 6 11 6.44772 11 7V12C11 12.2652 11.1054 12.5196 11.2929 12.7071L13.2929 14.7071C13.6834 15.0976 14.3166 15.0976 14.7071 14.7071C15.0976 14.3166 15.0976 13.6834 14.7071 13.2929L13 11.5858V7Z"/>
    </svg>
  ),
  "Research & Dissemination": (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5 text-[var(--sec)] shrink-0 opacity-80">
      <path d="M12 3L1 9L5 11.18V17.18L12 21L19 17.18V11.18L21 10.09V17H23V9L12 3ZM18.82 9L12 12.72L5.18 9L12 5.28L18.82 9ZM17 15.99L12 18.72L7 15.99V12.27L12 15L17 12.27V15.99Z"/>
    </svg>
  ),
};

const skills: Record<string, string[]> = {
  "Human-Centered Security": [
    "Decision support systems under uncertainty",
    "Explainable AI for security recommendations",
    "PhD research: making threat intelligence actionable",
  ],
  "AI & Threat Research": [
    "Multimodal fraud detection (NLP, URL analysis)",
    "EDR deployment and live threat analysis",
    "Pattern recognition across complex cyber systems",
  ],
  "Research & Dissemination": [
    "M.Sc. thesis in applied detection — in progress",
    "Conference talks and security workshops",
    "YouTube security education @pwn3dbypao",
  ],
};

const categories = Object.keys(skills);

const SkillsList = () => {
  const [selected, setSelected] = useState<string>(categories[0]);

  return (
    <div className="text-left w-full">
      <h3 className="text-[var(--white)] text-3xl md:text-4xl font-semibold mb-6">
        What I do
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Left: category list */}
        <div className="space-y-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelected(cat)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all duration-200 border ${
                selected === cat
                  ? "border-[#1e4a6e] bg-[#0d2540] text-white"
                  : "border-[#2a2a2a] bg-[#1c1c1c] text-[var(--white-icon)] hover:bg-[#242424] hover:text-white"
              }`}
            >
              {CategoryIcons[cat]}
              <span className="text-sm font-medium leading-tight">{cat}</span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
                className={`ml-auto w-4 h-4 shrink-0 transition-colors ${
                  selected === cat ? "text-[var(--sec)]" : "text-[#ffffff20]"
                }`}
              >
                <path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z"/>
              </svg>
            </button>
          ))}
        </div>

        {/* Right: skills panel */}
        <div className="bg-[#0d2540] border border-[#1e4a6e] rounded-xl p-5 flex flex-col justify-center min-h-[140px]">
          <div className="flex items-center gap-2 mb-4">
            {CategoryIcons[selected]}
            <p className="text-white text-sm font-semibold">{selected}</p>
          </div>
          <ul className="space-y-3">
            {skills[selected].map((item, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm text-[var(--white-icon)]">
                <span className="text-[var(--sec)] mt-0.5 shrink-0">›</span>
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export default SkillsList;
