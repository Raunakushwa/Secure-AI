import React from 'react';

interface RiskBadgeProps {
  score: number;
  size?: 'sm' | 'lg';
}

const RiskBadge: React.FC<RiskBadgeProps> = ({ score, size = 'sm' }) => {
  let colorClass = 'bg-green-500/20 text-green-400 border-green-500/30';
  let label = 'Low';

  if (score > 70) {
    colorClass = 'bg-red-500/20 text-red-400 border-red-500/30';
    label = 'High';
  } else if (score > 30) {
    colorClass = 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
    label = 'Medium';
  }

  const sizeClass = size === 'lg' 
    ? 'text-4xl font-bold w-24 h-24 rounded-full border-4 flex flex-col items-center justify-center'
    : 'text-xs font-medium px-2.5 py-0.5 rounded border';

  if (size === 'lg') {
      return (
          <div className={`${colorClass} ${sizeClass}`}>
              <span>{score}</span>
              <span className="text-[10px] uppercase opacity-75 tracking-wider font-semibold">{label}</span>
          </div>
      )
  }

  return (
    <span className={`${colorClass} ${sizeClass}`}>
      {label} ({score})
    </span>
  );
};

export default RiskBadge;