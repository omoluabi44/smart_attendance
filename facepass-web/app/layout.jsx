if (typeof window !== 'undefined' && !window.ResizeObserver) {
  window.ResizeObserver = require('resize-observer-polyfill').default;
}
import '@/app/ui/global.css';
import { inter, montserrat } from '@/app/ui/fonts';
import StoreProvider from './StoreProvider';
import ClientToasts from '@/app/ui/ClientToasts';
import 'katex/dist/katex.min.css';

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export const metadata = {
  title: {
    default: 'CoursePass | Smart Attendance & Classroom Platform',
    template: '%s | CoursePass',
  },
  description:
    'FacePass by CoursePass: instant classroom attendance, lecture materials, quizzes and 75% exam eligibility for university lecturers.',
  icons: {
    icon: '/icon.png',
    shortcut: '/icon.png',
    apple: '/icon.png',
  },
  openGraph: {
    title: 'CoursePass | Smart Attendance & Classroom Platform',
    description:
      'FacePass by CoursePass: attendance, materials and quizzes for university lecturers.',
    siteName: 'CoursePass',
    locale: 'en_US',
    type: 'website',
  },
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`scroll-smooth ${inter.variable} ${montserrat.variable}`}
    >
      <body
        className={`${inter.className} font-sans antialiased bg-[#FAFAFA] text-slate-900 selection:bg-blue-500/20 selection:text-blue-900 overflow-x-hidden`}
      >
        <StoreProvider>
          {children}
          <ClientToasts />
        </StoreProvider>
      </body>
    </html>
  );
}
