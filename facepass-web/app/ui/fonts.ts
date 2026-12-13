import { Inter, Montserrat } from 'next/font/google';

// CoursePass house fonts: Inter for body/UI, Montserrat for headings.
export const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const montserrat = Montserrat({
  subsets: ['latin'],
  variable: '--font-montserrat',
  display: 'swap',
});

// Legacy aliases: the codebase still references these names. They all resolve
// to Inter so the whole portal uses one text family.
export const roboto = inter;
export const lusitana = inter;
export const jetbrainsMono = inter;
