import React from 'react';
import Image from 'next/image';
import { montserrat, inter } from '@/app/ui/fonts';

interface CoursePassLogoProps {
  theme?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showBadge?: boolean;
}

/**
 * CoursePass lockup. The lecturer portal is a CoursePass product, so the
 * CoursePass mark and name lead, with FacePass shown as the product line.
 */
export default function CoursePassLogo({
  theme = 'light',
  size = 'md',
  showBadge = true,
}: CoursePassLogoProps) {
  const isDark = theme === 'dark';

  const markSizes = { sm: 28, md: 34, lg: 42 };
  const textSizes = {
    sm: 'text-lg',
    md: 'text-xl',
    lg: 'text-2xl',
  };

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <Image
        src="/logo.png"
        alt="CoursePass"
        width={markSizes[size]}
        height={markSizes[size]}
        className="shrink-0"
        priority
      />
      <div className="flex flex-col justify-center">
        <span
          className={`${montserrat.className} ${textSizes[size]} font-extrabold tracking-tight leading-none ${
            isDark ? 'text-white' : 'text-slate-950'
          }`}
        >
          Course<span className={isDark ? 'text-blue-400' : 'text-blue-500'}>Pass</span>
        </span>
        {showBadge && (
          <span
            className={`${inter.className} text-[10px] font-medium uppercase tracking-wider mt-1 ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            FacePass
          </span>
        )}
      </div>
    </div>
  );
}
