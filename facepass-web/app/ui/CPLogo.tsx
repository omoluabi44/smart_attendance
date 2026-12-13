// Copied verbatim from coursepass-web/app/ui/CPLogo.tsx so the lecturer portal
// renders the same lockup as coursepass.app. Keep this file in sync with the
// CoursePass web project rather than editing it here.
import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { montserrat } from '@/app/ui/fonts';

interface CourspassLogoProps {
  href?: string | null;
  className?: string;
}

export default function CourspassLogo({ href = '/', className = '' }: CourspassLogoProps) {
  const content = (
    <div className={`flex flex-row justify-start gap-2 items-center group cursor-pointer ${className}`}>
      <div className="relative overflow-visible shrink-0 origin-bottom">
        <Image
          src="/logo.png"
          width={40}
          height={40}
          className="hidden md:block object-contain origin-bottom animate-logo-tilt transition-transform duration-300 group-hover:rotate-[18deg] group-hover:scale-110"
          alt="CoursePass Logo"
          priority
        />
        <Image
          src="/logo.png"
          width={30}
          height={30}
          className="block md:hidden object-contain origin-bottom animate-logo-tilt transition-transform duration-300 group-hover:rotate-[18deg] group-hover:scale-110"
          alt="CoursePass Logo"
          priority
        />
      </div>
      <p className={`${montserrat.className} text-lg sm:text-xl md:text-2xl text-blue-500 font-bold group-hover:opacity-90 transition-opacity tracking-tight`}>
        CoursePass
      </p>
    </div>
  );

  if (href === null || href === '') {
    return content;
  }

  return (
    <Link href={href} className="inline-flex items-center" title="CoursePass Home">
      {content}
    </Link>
  );
}
