import React from 'react';

interface NestlyLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

export const NestlyLogo: React.FC<NestlyLogoProps> = ({ size = 'md', showTagline = false }) => {
  const iconDim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconDim} rounded-xl bg-[#244C3A] flex items-center justify-center shadow-sm shrink-0`}
      >
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
          <path
            d="M6.5 15.5L16 7.5L25.5 15.5V24C25.5 24.8284 24.8284 25.5 24 25.5H8C7.17157 25.5 6.5 24.8284 6.5 24V15.5Z"
            stroke="#F8F8F4"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M11.5 18.5L14.5 21.5L21 14.5"
            stroke="#F2D58A"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="leading-tight">
        <span className={`${textSize} font-semibold tracking-tight text-[#242824]`}>Nestly</span>
        {showTagline && (
          <p className="text-xs text-[#616961] font-normal">Family chats in. To-dos out.</p>
        )}
      </div>
    </div>
  );
};
