import { useState } from 'react';
import { motion } from 'motion/react';
import { LogOut, Menu, Search, X } from 'lucide-react';
import type { ViewId } from '../data/shipyardsData';
import type { PlatformSession } from '../utils/authLogic';
import { MagneticButton } from './MagneticButton';

interface NavbarProps {
  activeView: ViewId;
  activeLandingSection?: ViewId;
  session: PlatformSession | null;
  onNavigate: (view: ViewId) => void;
  onScrollToSection: (sectionId: string, navKey: ViewId) => void;
  onOpenLogin: () => void;
  onSignOut: () => void;
  onOpenCommandPalette: () => void;
}

const LANDING_SECTIONS: Array<{
  key: ViewId;
  sectionId: string;
  label: string;
}> = [
  { key: 'home', sectionId: 'section-overview', label: 'Overview' },
  { key: 'yard', sectionId: 'section-yard', label: 'The Yard' },
  { key: 'builders', sectionId: 'section-builders', label: 'Builders' },
  { key: 'how', sectionId: 'section-how', label: 'How It Works' },
  { key: 'hire', sectionId: 'section-hire', label: 'For Founders' },
];

const PLATFORM_VIEWS: Array<{ id: ViewId; label: string }> = [
  { id: 'yard', label: 'The Yard' },
  { id: 'builders', label: 'Builders' },
  { id: 'how', label: 'GitHub Connect' },
  { id: 'hire', label: 'For Founders' },
  { id: 'home', label: 'Overview' },
];

export function Navbar({
  activeView,
  activeLandingSection = 'home',
  session,
  onNavigate,
  onScrollToSection,
  onOpenLogin,
  onSignOut,
  onOpenCommandPalette,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAuthenticated = session !== null;

  function handleBrandClick() {
    setMobileMenuOpen(false);
    if (!isAuthenticated) {
      onScrollToSection('section-overview', 'home');
    } else {
      onNavigate('yard');
    }
  }

  function handleLandingClick(sectionId: string, navKey: ViewId) {
    setMobileMenuOpen(false);
    onScrollToSection(sectionId, navKey);
  }

  function handlePlatformClick(view: ViewId) {
    setMobileMenuOpen(false);
    onNavigate(view);
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-[#09090B]/90 backdrop-blur-xl">
      <div
        className={`mx-auto flex h-16 items-center justify-between gap-8 px-5 sm:px-8 ${
          isAuthenticated ? 'max-w-[1360px]' : 'max-w-[1200px]'
        }`}
      >
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            handleBrandClick();
          }}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[17px] font-semibold tracking-[-0.02em] text-[#FAFAFA] no-underline transition-opacity duration-150 hover:opacity-85"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5 text-[#FAFAFA]"
          >
            <path
              d="M4 15.5L12 19L20 15.5M6.5 11.5L12 4L17.5 11.5H6.5Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>ShipYards</span>
        </a>

        {/* Zone 2: Desktop Navigation */}
        {isAuthenticated ? (
          <nav
            aria-label="Workspace navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {PLATFORM_VIEWS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePlatformClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex h-9 shrink-0 items-center whitespace-nowrap px-3 text-[13.5px] font-medium transition-colors duration-150 ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                      data-testid="navbar-route-indicator"
                      className="pointer-events-none absolute inset-x-2 bottom-0.5 flex items-center"
                      aria-hidden="true"
                    >
                      <span className="h-[5px] w-[5px] shrink-0 border border-white/80 bg-[#09090B]" />
                      <span className="h-[1px] flex-1 bg-white/80" />
                      <span className="h-[5px] w-[5px] shrink-0 border border-white/80 bg-[#09090B]" />
                    </motion.span>
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        ) : (
          <nav
            aria-label="Landing page sections"
            className="hidden items-center gap-1 md:flex"
          >
            {LANDING_SECTIONS.map((item) => {
              const isActive =
                activeView === 'home' && activeLandingSection === item.key;
              return (
                <button
                  key={item.sectionId}
                  type="button"
                  onClick={() => handleLandingClick(item.sectionId, item.key)}
                  className={`relative inline-flex h-9 shrink-0 items-center whitespace-nowrap px-3 text-[13.5px] font-medium transition-colors duration-150 ${
                    isActive
                      ? 'text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                      data-testid="navbar-route-indicator"
                      className="pointer-events-none absolute inset-x-2 bottom-0.5 flex items-center"
                      aria-hidden="true"
                    >
                      <span className="h-[5px] w-[5px] shrink-0 border border-white/80 bg-[#09090B]" />
                      <span className="h-[1px] flex-1 bg-white/80" />
                      <span className="h-[5px] w-[5px] shrink-0 border border-white/80 bg-[#09090B]" />
                    </motion.span>
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Zone 3: Primary Action & Mobile Drawer Trigger */}
        <div className="flex shrink-0 items-center gap-2.5">
          {isAuthenticated ? (
            <>
              <span className="font-mono-tabular hidden border border-white/[0.08] bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium text-[#34D399] lg:inline-flex">
                {session.persona === 'founder' ? 'Founder' : 'Builder'}
              </span>

              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Open command palette (Command + K)"
                className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap border border-white/[0.12] bg-[#0D0D10] px-2.5 text-[12.5px] text-[#A1A1AA] transition-colors duration-150 hover:border-white/[0.26] hover:bg-[#111114] hover:text-[#FAFAFA]"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <kbd className="font-mono-tabular hidden text-[11px] text-[#8B8B94] sm:inline">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap border border-white/[0.16] bg-[#0D0D10] px-3.5 text-[13px] font-medium text-[#FAFAFA] transition-colors duration-150 hover:border-white/[0.3] hover:bg-[#141418]"
              >
                <span className="hidden sm:inline">
                  {session.name.split(' ')[0]} ·
                </span>
                <span>Sign out</span>
                <LogOut className="h-3.5 w-3.5 text-[#A1A1AA]" aria-hidden="true" />
              </button>
            </>
          ) : (
            <MagneticButton
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenLogin();
              }}
              className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap border border-[#FAFAFA] bg-[#FAFAFA] px-4 text-[13.5px] font-semibold text-[#09090B] transition-colors duration-150 hover:bg-[#E4E4E7]"
            >
              Sign in
            </MagneticButton>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-white/[0.12] bg-[#0D0D10] text-[#D4D4D8] transition-colors duration-150 hover:border-white/[0.26] hover:bg-[#111114] hover:text-[#FAFAFA] md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-white/[0.08] bg-[#09090B] px-5 py-3 md:hidden"
        >
          <div className="flex flex-col divide-y divide-white/[0.06] border border-white/[0.08]">
            {isAuthenticated
              ? PLATFORM_VIEWS.map((item) => {
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePlatformClick(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex h-11 items-center justify-between px-3.5 text-left text-[14.5px] font-medium transition-colors duration-150 ${
                        isActive
                          ? 'bg-[#111114] text-[#FAFAFA]'
                          : 'text-[#A1A1AA] hover:bg-[#0D0D10] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {isActive && (
                        <span className="font-mono-tabular text-[11px] text-[#FAFAFA]">
                          Current
                        </span>
                      )}
                    </button>
                  );
                })
              : LANDING_SECTIONS.map((item) => (
                  <button
                    key={item.sectionId}
                    type="button"
                    onClick={() => handleLandingClick(item.sectionId, item.key)}
                    className="flex h-11 items-center justify-between px-3.5 text-left text-[14.5px] font-medium text-[#A1A1AA] transition-colors duration-150 hover:bg-[#0D0D10] hover:text-[#FAFAFA]"
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
          </div>
        </nav>
      )}
    </header>
  );
}
