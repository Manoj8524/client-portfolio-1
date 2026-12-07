'use client';

import React, { useRef, useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { motion, useScroll, useTransform } from 'framer-motion';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import type { SiteContent, HeroPosterItem, WorkProjectItem } from '@/lib/contentStore';
import { resolveCardRatio } from '@/lib/ratioUtils';
import { fetchContentSection } from '@/lib/clientContent';
import ProjectGalleryModal from '@/components/works/ProjectGalleryModal';
import defaultContent from '@/data/siteContent.json';

interface StarterHomeProps {
  initialData?: SiteContent;
}

export default function StarterHome({ initialData }: StarterHomeProps) {
  const [content, setContent] = useState<SiteContent>(initialData || (defaultContent as SiteContent));
  const [activeCategory, setActiveCategory] = useState<string>('BRANDING');
  const [selectedProject, setSelectedProject] = useState<WorkProjectItem | null>(null);
  const watchRef = useRef<HTMLDivElement>(null);
  const galaxyContainerRef = useRef<HTMLDivElement>(null);

  // Sync latest home & works updates from scoped endpoint on mount (deduplicated)
  useEffect(() => {
    let active = true;
    void fetchContentSection('home').then((data) => {
      if (active && data?.home) {
        setContent((prev) => ({
          ...prev,
          home: data.home || prev.home,
          works: data.works || prev.works,
        }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Featured watch scroll parallax
  const { scrollYProgress: watchProgress } = useScroll({
    target: watchRef,
    offset: ['start end', 'end start'],
  });
  const watchScale = useTransform(watchProgress, [0, 0.5, 1], [0.98, 1.02, 0.99]);

  // Galaxy Zoom pinned portal dive into the Works page
  const { scrollYProgress: galaxyProgress } = useScroll({
    target: galaxyContainerRef,
    offset: ['start start', 'end end'],
  });

  // Scale zoom effect: typography smoothly zooms forward into camera & dissolves
  // Peaks at last zoom point (~0.50) where it flies past camera
  const textZoom = useTransform(galaxyProgress, (v) => {
    if (v <= 0.0) return 1;
    if (v >= 0.50) return 5.5;
    return 1 + (v / 0.50) * 4.5;
  });
  const textOpacity = useTransform(galaxyProgress, (v) => {
    if (v <= 0.25) return 1;
    if (v >= 0.48) return 0;
    return 1 - (v - 0.25) / (0.48 - 0.25);
  });
  const galaxyBackdropScale = useTransform(galaxyProgress, (v) => {
    if (v <= 0.0) return 1;
    if (v >= 0.55) return 1.30;
    return 1 + (v / 0.55) * 0.30;
  });
  const galaxyBackdropOpacity = useTransform(galaxyProgress, (v) => {
    if (v <= 0.28) return 1;
    if (v >= 0.50) return 0;
    return 1 - (v - 0.28) / (0.50 - 0.28);
  });

  // CTA button fades smoothly as dive begins
  const galaxyCtaOpacity = useTransform(galaxyProgress, (v) => {
    if (v <= 0.0) return 1;
    if (v >= 0.12) return 0;
    return 1 - v / 0.12;
  });
  const galaxyCtaY = useTransform(galaxyProgress, [0, 0.12], [0, 24]);

  // WORKS PAGE OPENS IN A ZOOM OUT FROM THE LAST ZOOM POINT:
  // Directly from the peak zoom point (0.45), Works page emerges at scale 1.32
  // and smoothly ZOOMS OUT to scale 1.0 (crisp full screen)!
  const worksScale = useTransform(galaxyProgress, (v) => {
    if (v <= 0.45) return 1.32;
    if (v >= 0.85) return 1.0;
    return 1.32 - ((v - 0.45) / (0.85 - 0.45)) * 0.32;
  });
  const worksOpacity = useTransform(galaxyProgress, (v) => {
    if (v <= 0.45) return 0;
    if (v >= 0.68) return 1;
    return (v - 0.45) / (0.68 - 0.45);
  });

  // Smooth zero-lag URL synchronization: reflect /works as user dives into works archive
  useEffect(() => {
    const unsubscribe = galaxyProgress.on('change', (latest) => {
      if (latest >= 0.70 && typeof window !== 'undefined' && window.location.pathname === '/') {
        window.history.replaceState(null, '', '/works');
      } else if (latest < 0.40 && typeof window !== 'undefined' && window.location.pathname === '/works') {
        window.history.replaceState(null, '', '/');
      }
    });
    return () => unsubscribe();
  }, [galaxyProgress]);

  const scrollToNext = () => {
    const el = document.getElementById('featured-showcase');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const { home, works } = content;
  const { hero, brandsTicker, zoomSection } = home;
  const heroPosterRatio = hero?.posterAspectRatio || '4/5';
  const defaultGridRatio = works?.gridAspectRatio || '2/3';

  const renderColumn = (posters: HeroPosterItem[], animationClass: string) => {
    const loopPosters = [...posters, ...posters];
    return (
      <div className="relative flex-1 h-full overflow-hidden select-none">
        <div
          className={`flex flex-col gap-3 sm:gap-4 md:gap-5 ${animationClass}`}
          style={{ animationDuration: `${Math.max(1, posters.length) * 4.5}s` }}
        >
          {loopPosters.map((poster, idx) => (
            <div
              key={`${poster.image}-${idx}`}
              style={{ aspectRatio: heroPosterRatio }}
              className="group/poster relative w-full rounded-xl sm:rounded-2xl overflow-hidden bg-neutral-900 border border-white/5 shadow-2xl flex-shrink-0"
            >
              <Image
                src={poster.image}
                alt={poster.title || 'Film Poster'}
                fill
                sizes="(max-width: 640px) 33vw, (max-width: 1024px) 25vw, 20vw"
                className="object-cover object-center group-hover/poster:scale-105 transition-transform duration-700 ease-out select-none"
                priority={idx < 4}
                loading={idx < 4 ? undefined : 'lazy'}
                quality={85}
                unoptimized={Boolean(poster.image?.startsWith('http') || poster.image?.startsWith('data:'))}
              />
              <div className="absolute inset-0 bg-black/0 group-hover/poster:bg-black/20 transition-colors duration-300" />
            </div>
          ))}
        </div>
      </div>
    );
  };

  const categories = (works?.categories || [
    'BRANDING',
    'FILM POSTERS',
    'SOCIAL MEDIA CREATIVES',
    'PRINT & ADS',
  ]).filter((c) => c.toUpperCase() !== 'ALL');
  const allProjects = works?.projects || [];
  const filteredProjects = allProjects.filter((item) => item.category?.toUpperCase() === activeCategory.toUpperCase());

  return (
    <div className="w-full bg-black text-white font-ppmori overflow-x-clip p-0 m-0 selection:bg-[#fec52d] selection:text-black">
      {/* =========================================================================
          SECTION 1: HERO - DYNAMIC 5-COLUMN CONTINUOUS VERTICAL POSTER MATRIX
          Mobile: Exactly 3 responsive columns visible
          Tablet / Desktop: 4 to 5 continuous lanes
          ========================================================================= */}
      <section className="relative w-full h-screen min-h-[700px] flex flex-col justify-between items-center overflow-hidden pt-20 p-0 m-0">
        {/* Background Continuous Upward Scrolling Poster Lanes */}
        <div className="absolute inset-0 z-0 flex gap-2.5 sm:gap-4 md:gap-5 px-2 sm:px-6 md:px-8 py-0 overflow-hidden pointer-events-none select-none">
          {renderColumn(hero.posterColumns?.lane1 || [], 'animate-scroll-lane-1')}
          {renderColumn(hero.posterColumns?.lane2 || [], 'animate-scroll-lane-2')}
          {renderColumn(hero.posterColumns?.lane3 || [], 'animate-scroll-lane-3')}
          <div className="hidden sm:block flex-1 h-full">
            {renderColumn(hero.posterColumns?.lane4 || [], 'animate-scroll-lane-4')}
          </div>
          <div className="hidden md:block flex-1 h-full">
            {renderColumn(hero.posterColumns?.lane5 || [], 'animate-scroll-lane-5')}
          </div>
        </div>

        {/* Cinematic Vignette Overlays - Softened for clear, vibrant poster visibility */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/60 z-10 pointer-events-none" />
        <div className="absolute inset-0 bg-radial from-transparent via-transparent to-black/35 z-10 pointer-events-none" />

        {/* Top spacer */}
        <div className="h-10" />

        {/* Clean Hero View matching full poster wall */}
        <div className="flex-1" />

        {/* Hero Footer Bar */}
        <div className="relative z-20 w-full px-6 sm:px-10 md:px-16 pb-8 flex flex-row items-center justify-between text-[12px] font-medium text-[rgb(130,130,130)] pointer-events-auto">
          <button
            onClick={scrollToNext}
            className="inline-flex items-center gap-2 text-neutral-400 hover:text-white transition-colors group cursor-pointer"
          >
            <span className="w-6 h-6 rounded-full border border-neutral-700 flex items-center justify-center group-hover:border-[#fec52d] group-hover:text-[#fec52d] transition-colors">
              <ArrowDown className="w-3 h-3 group-hover:translate-y-0.5 transition-transform" />
            </span>
            <span className="uppercase tracking-widest text-[11px] font-mono">SCROLL TO DISCOVER</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] font-mono text-neutral-500 uppercase tracking-widest">
            <span className="w-2 h-2 rounded-full bg-[#fec52d] animate-pulse" />
            <span>CONTINUOUS CINEMATIC FEED</span>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2: 3-COLUMN SHOWCASE CARDS (Classic Full-Bleed 01.psb Design)
          ZERO GAP, ZERO PADDING, EDGE-TO-EDGE
          ========================================================================= */}
      <section
        id="featured-showcase"
        className="w-full p-0 m-0 bg-black border-t border-neutral-900/80"
      >
        <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-0 p-0 m-0">
          {(home.showcaseCards || []).slice(0, 3).map((card, idx) => (
            <Link
              key={idx}
              href={card.link || '/works'}
              className={`group relative aspect-[1600/2012] w-full block overflow-hidden rounded-none border-neutral-900/80 bg-neutral-950 ${
                idx < 2 ? 'border-b md:border-b-0 md:border-r' : ''
              }`}
            >
              <Image
                src={card.image || `/extracted_assets/home/home_showcase_${idx + 1}.webp`}
                alt={card.title || 'Portfolio Showcase'}
                fill
                sizes="(max-width: 768px) 100vw, 33.33vw"
                className="object-cover object-center transform group-hover:scale-105 transition-transform duration-700 ease-out"
                quality={90}
                unoptimized={Boolean((card.image || '').startsWith('http') || (card.image || '').startsWith('data:'))}
              />
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-300" />
              <div className="absolute bottom-6 right-6 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                <div className="w-10 h-10 rounded-full bg-[#fec52d] text-black flex items-center justify-center shadow-lg">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* =========================================================================
          SECTION 3: WIDE FEATURED PROJECT (Classic Full-Bleed 01.psb Design)
          ZERO GAP WITH SECTION 2, FULL BLEED EDGE-TO-EDGE
          ========================================================================= */}
      <section
        ref={watchRef}
        className="w-full p-0 m-0 bg-black overflow-hidden border-t border-neutral-900/80"
      >
        <Link
          href={home.featuredWatch?.cta?.href || '/works?category=PRINT+%26+ADS'}
          className="group relative block aspect-[4800/1983] w-full overflow-hidden rounded-none bg-neutral-950 cursor-pointer"
        >
          <motion.div style={{ scale: watchScale }} className="relative w-full h-full will-change-transform">
            <Image
              src={home.featuredWatch?.image || '/extracted_assets/home/home_featured_watch.webp'}
              alt={home.featuredWatch?.title || 'Featured Project'}
              fill
              sizes="100vw"
              className="object-cover object-center select-none group-hover:scale-105 transition-transform duration-1000 ease-out"
              quality={92}
              unoptimized={Boolean((home.featuredWatch?.image || '').startsWith('http') || (home.featuredWatch?.image || '').startsWith('data:'))}
            />
          </motion.div>
        </Link>
      </section>

      {/* =========================================================================
          SECTION 4: SPLIT 2-COLUMN SHOWCASE (Classic Full-Bleed 01.psb Design)
          ZERO GAP, FULL BLEED EDGE-TO-EDGE
          ========================================================================= */}
      <section className="w-full p-0 m-0 bg-black border-t border-neutral-900/80">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-0 p-0 m-0">
          {/* Left: Laptop Mockup (Width 2788 / 4800 ~ 58%) */}
          <Link
            href={home.splitShowcase?.leftLink || '/works?category=PRINT+%26+ADS'}
            className="lg:col-span-7 group relative block aspect-[2788/1437] w-full overflow-hidden rounded-none border-b lg:border-b-0 lg:border-r border-neutral-900/80 bg-neutral-950"
          >
            <Image
              src={home.splitShowcase?.leftImage || '/extracted_assets/home/home_split_laptop.webp'}
              alt={home.splitShowcase?.leftAlt || 'Devices & Mockups'}
              fill
              sizes="(max-width: 1024px) 100vw, 58.33vw"
              className="object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
              quality={90}
              unoptimized={Boolean((home.splitShowcase?.leftImage || '').startsWith('http') || (home.splitShowcase?.leftImage || '').startsWith('data:'))}
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-300" />
          </Link>

          {/* Right: Smartphone Design Projects (Width 2012 / 4800 ~ 42%) */}
          <Link
            href={home.splitShowcase?.rightLink || '/works?category=BRANDING'}
            className="lg:col-span-5 group relative block aspect-[2012/1437] w-full overflow-hidden rounded-none bg-neutral-950"
          >
            <Image
              src={home.splitShowcase?.rightImage || '/extracted_assets/home/home_split_mobile.webp'}
              alt={home.splitShowcase?.rightAlt || 'R Design Mobile Projects'}
              fill
              sizes="(max-width: 1024px) 100vw, 41.67vw"
              className="object-cover object-center group-hover:scale-105 transition-transform duration-700 ease-out"
              quality={90}
              unoptimized={Boolean((home.splitShowcase?.rightImage || '').startsWith('http') || (home.splitShowcase?.rightImage || '').startsWith('data:'))}
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors duration-300" />
          </Link>
        </div>
      </section>

      {/* =========================================================================
          SECTION 5: BRANDS I'VE WORKED WITH (Classic Full-Bleed Infinite Ticker)
          Full-bleed marquee ticker with zero side padding
          ========================================================================= */}
      <section className="w-full py-16 sm:py-20 bg-black overflow-hidden border-t border-neutral-900/80">
        <div className="w-full mb-10 text-center">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="font-horas text-3xl sm:text-4xl md:text-5xl uppercase font-bold tracking-wider text-white"
          >
            {brandsTicker?.title || 'BRANDS I’VE WORKED WITH'}
          </motion.h2>
        </div>

        {/* Seamless Double-Strip Infinite Marquee with Dynamic Size */}
        {(() => {
          const desktopHeight = brandsTicker?.imageHeight || 160;
          const mobileHeight = brandsTicker?.mobileHeight || Math.round(desktopHeight * 0.65);
          const imageFit = brandsTicker?.imageFit || 'contain';
          const opacity = brandsTicker?.opacity ?? 0.85;
          const hasIndividualLogos = brandsTicker?.logos && brandsTicker.logos.length > 0;

          return (
            <div
              className="relative w-full overflow-hidden select-none py-4"
              style={{
                ['--brand-desk-height' as string]: `${desktopHeight}px`,
                ['--brand-mob-height' as string]: `${mobileHeight}px`,
              }}
            >
              <div className="animate-marquee flex items-center">
                {hasIndividualLogos ? (
                  <>
                    {/* Strip 1 - Individual Brand Logos */}
                    <div
                      className="flex-shrink-0 flex items-center gap-12 sm:gap-16 md:gap-20 pr-12 sm:pr-16 md:pr-20 h-[var(--brand-mob-height)] sm:h-[var(--brand-desk-height)]"
                    >
                      {brandsTicker.logos!.map((logo, idx) => (
                        <div
                          key={`strip1-${logo.id || idx}`}
                          className="flex-shrink-0 flex items-center justify-center h-full"
                          style={{
                            height: logo.height ? `${logo.height}px` : undefined,
                          }}
                        >
                          <img
                            src={logo.image}
                            alt={logo.name || 'Brand Logo'}
                            style={{
                              height: '100%',
                              width: 'auto',
                              objectFit: imageFit,
                              opacity,
                            }}
                            className="max-w-none hover:opacity-100 transition-opacity"
                            draggable={false}
                          />
                        </div>
                      ))}
                    </div>

                    {/* Strip 2 - Repeat for Seamless Infinite Loop */}
                    <div
                      className="flex-shrink-0 flex items-center gap-12 sm:gap-16 md:gap-20 pr-12 sm:pr-16 md:pr-20 h-[var(--brand-mob-height)] sm:h-[var(--brand-desk-height)]"
                      aria-hidden="true"
                    >
                      {brandsTicker.logos!.map((logo, idx) => (
                        <div
                          key={`strip2-${logo.id || idx}`}
                          className="flex-shrink-0 flex items-center justify-center h-full"
                          style={{
                            height: logo.height ? `${logo.height}px` : undefined,
                          }}
                        >
                          <img
                            src={logo.image}
                            alt={logo.name || 'Brand Logo'}
                            style={{
                              height: '100%',
                              width: 'auto',
                              objectFit: imageFit,
                              opacity,
                            }}
                            className="max-w-none hover:opacity-100 transition-opacity"
                            draggable={false}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Strip 1 - Seamless Banner Strip */}
                    <div
                      id="brands-ticker-strip-1"
                      className="flex-shrink-0 flex items-center w-auto h-[var(--brand-mob-height)] sm:h-[var(--brand-desk-height)]"
                    >
                      <img
                        src={brandsTicker?.image || '/extracted_assets/home/home_brands_ticker.webp'}
                        alt="Client Brands"
                        style={{
                          height: '100%',
                          width: 'auto',
                          objectFit: imageFit,
                          opacity,
                        }}
                        className="max-w-none hover:opacity-100 transition-opacity"
                        draggable={false}
                      />
                    </div>
                    {/* Strip 2 - Repeat for Seamless Infinite Loop */}
                    <div
                      id="brands-ticker-strip-2"
                      className="flex-shrink-0 flex items-center w-auto h-[var(--brand-mob-height)] sm:h-[var(--brand-desk-height)]"
                      aria-hidden="true"
                    >
                      <img
                        src={brandsTicker?.image || '/extracted_assets/home/home_brands_ticker.webp'}
                        alt="Client Brands"
                        style={{
                          height: '100%',
                          width: 'auto',
                          objectFit: imageFit,
                          opacity,
                        }}
                        className="max-w-none hover:opacity-100 transition-opacity"
                        draggable={false}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })()}
      </section>

      {/* =========================================================================
          SECTION 6: CINEMATIC PORTAL DIVE — ZOOM INTO SELECTED ARCHIVE
          The typography zooms forward into camera past screen (peak zoom),
          and directly from that last zoom point, the Works Page opens in a ZOOM OUT
          (scale 1.32 -> 1.0) with zero bottom scroll and zero black screen.
          ========================================================================= */}
      <section
        ref={galaxyContainerRef}
        className="relative w-full h-[180vh] bg-black p-0 m-0 border-t border-neutral-900/80"
      >
        <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center bg-black">

          {/* ── LAYER 0: Cinematic backdrop (only renders if backdropImage is added in Admin) ── */}
          {zoomSection?.backdropImage ? (
            <motion.div
              style={{
                scale: galaxyBackdropScale,
                opacity: galaxyBackdropOpacity,
              }}
              className="absolute inset-0 z-0 select-none pointer-events-none will-change-transform"
            >
              <Image
                src={zoomSection.backdropImage}
                alt="Cinematic Portal Backdrop"
                fill
                sizes="100vw"
                className="object-cover object-center select-none"
                quality={95}
                priority
                unoptimized={Boolean(zoomSection.backdropImage?.startsWith('http') || zoomSection.backdropImage?.startsWith('data:'))}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80 z-1" />
            </motion.div>
          ) : (
            <div className="absolute inset-0 z-0 bg-black" />
          )}

          {/* ── LAYER 1: PRE-LOADED WORKS HERO EMERGING FROM INSIDE THE ZOOM (ZOOM OUT) ── */}
          {/* As the zoom reaches its peak, the Works Hero opens with a ZOOM OUT (scale: 1.32 -> 1.0) */}
          <motion.div
            style={{
              scale: worksScale,
              opacity: worksOpacity,
            }}
            className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden pointer-events-none will-change-transform"
          >
            <div className="absolute inset-0 z-0">
              <Image
                src={works?.backgroundImage || '/extracted_assets/work/work_hero_bg_clean.webp'}
                alt="Works Background"
                fill
                sizes="100vw"
                className="object-cover object-center select-none"
                quality={92}
                priority
              />
              {/* Left-to-right dark gradient for text legibility, preserving right-side artwork */}
              <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-transparent z-1" />
              {/* Bottom vignette */}
              <div
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent z-1"
                style={{ opacity: works?.heroOverlayOpacity ?? 0.4 }}
              />
            </div>

            {/* Left-aligned content block exactly matching reference layout */}
            <div className="relative z-10 w-full h-full flex flex-col justify-center items-start px-8 sm:px-16 md:px-20 lg:px-28 max-w-5xl">
              <p className="text-xs sm:text-sm font-mono uppercase tracking-[0.25em] sm:tracking-[0.3em] text-[#fec52d] mb-4 sm:mb-5 drop-shadow-md">
                {works?.heroTag || '// EXPLORE A SELECTION OF MY WORK'}
              </p>
              <h1 className="font-horas text-6xl sm:text-8xl md:text-9xl lg:text-[115px] uppercase font-bold tracking-tight text-white leading-[0.88] drop-shadow-[0_4px_30px_rgba(0,0,0,0.95)]">
                {(works?.title || 'FROM VISION TO VISUAL').split(' ').map((word, i, arr) => (
                  <span key={i} className="block">
                    {word}
                    {i === arr.length - 1 && !word.endsWith('.') ? '.' : ''}
                  </span>
                ))}
              </h1>
              <p className="mt-6 font-ppmori text-xs sm:text-sm text-neutral-300 max-w-md leading-relaxed uppercase tracking-widest drop-shadow-md">
                {works?.subtitle || 'BRANDING, GRAPHIC DESIGN AND VISUAL STORYTELLING'}
              </p>
            </div>
          </motion.div>

          {/* ── LAYER 2: Zooming Typography (scales forward smoothly past camera & dissolves) ── */}
          <motion.div
            style={{
              scale: textZoom,
              opacity: textOpacity,
            }}
            className="relative z-20 flex flex-col items-center text-center select-none pointer-events-none px-6 will-change-transform"
          >
            {/* 3-Line Cinematic Typography matching original 01.psb portal design */}
            <div className="flex flex-col items-center select-none drop-shadow-[0_8px_32px_rgba(0,0,0,0.95)]">
              {/* Line 1: ZOOM */}
              <h2 className="font-horas text-6xl sm:text-8xl md:text-9xl lg:text-[140px] uppercase font-bold tracking-tight text-white leading-[0.88]">
                {zoomSection?.word1 || 'ZOOM'}
              </h2>

              {/* Line 2: INTO THE */}
              <h3 className="font-horas text-3xl sm:text-5xl md:text-6xl lg:text-[76px] uppercase font-bold tracking-[0.2em] text-[#fec52d] leading-[0.92] mt-2 sm:mt-3">
                {zoomSection?.word2 || 'INTO THE'}
              </h3>

              {/* Line 3: EXTRAORDINARY */}
              <h2 className="font-horas text-5xl sm:text-7xl md:text-8xl lg:text-[124px] uppercase font-bold tracking-tight text-white leading-[0.88] mt-2 sm:mt-3">
                {zoomSection?.word3 || 'EXTRAORDINARY'}
              </h2>
            </div>

            {/* Sub line */}
            <p className="mt-6 font-ppmori text-sm sm:text-base text-neutral-400 max-w-sm leading-relaxed">
              {zoomSection?.subtitle || 'Scroll to dive into selected works'}
            </p>
          </motion.div>

          {/* ── LAYER 3: CTA Button ── */}
          <motion.div
            style={{ opacity: galaxyCtaOpacity, y: galaxyCtaY }}
            className="absolute bottom-12 z-20 pointer-events-auto"
          >
            <Link
              href={zoomSection?.cta?.href || '/works'}
              className="px-8 py-3.5 rounded-full bg-white/10 backdrop-blur-xl border border-white/25 text-white hover:bg-[#fec52d] hover:text-black font-medium text-xs sm:text-sm uppercase tracking-[0.2em] transition-all duration-300 shadow-2xl flex items-center gap-3 group cursor-pointer"
            >
              <span>{zoomSection?.cta?.label || 'Initiate Collaboration'}</span>
              <ArrowUpRight className="w-4 h-4 group-hover:rotate-45 transition-transform" />
            </Link>
          </motion.div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 7: WORKS ARCHIVE — Category Tabs & Portfolio Grid
          Seamlessly attached below the portal zoom — ZERO LAG, ZERO RELOAD.
          ========================================================================= */}
      <div id="works-section" className="relative w-full bg-black text-white font-ppmori z-30">
        {/* Category Navigation Tabs (sticky top-20) */}
        <section className="sticky top-20 z-30 w-full bg-black/90 backdrop-blur-xl border-y border-neutral-900/80 py-3 sm:py-4 px-3 sm:px-6">
          <div className="max-w-7xl mx-auto flex items-center justify-start sm:justify-center w-full overflow-hidden">
            <nav className="flex items-center gap-2 sm:gap-6 md:gap-8 overflow-x-auto no-scrollbar py-1 px-1 sm:px-0 select-none scroll-smooth w-full sm:w-auto">
              {categories.map((cat) => {
                const isActive = activeCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setActiveCategory(cat)}
                    className={`relative text-xs sm:text-sm font-medium uppercase tracking-[0.14em] sm:tracking-[0.18em] transition-all duration-300 cursor-pointer py-1.5 px-3.5 sm:px-4 rounded-full whitespace-nowrap flex-shrink-0 ${
                      isActive
                        ? 'text-[#fec52d] font-semibold bg-neutral-900 border border-[#fec52d]/40 shadow-[0_0_12px_rgba(254,197,45,0.12)]'
                        : 'text-neutral-400 hover:text-[#fec52d] hover:bg-neutral-900/50'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </nav>
          </div>
        </section>

        {/* Portfolio 4-Column Grid (Magic in White 2:3 ratio) */}
        <section id="work-grid" className="w-full p-0 m-0 bg-black">
          <div className="w-full grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-0 p-0 m-0">
            {filteredProjects.map((item, idx) => {
              const itemRatio = resolveCardRatio(
                item.aspectRatio,
                item.category,
                activeCategory,
                works?.categoryRatios,
                works?.gridAspectRatio || defaultGridRatio
              );
              const itemPosition = item.objectPosition || 'center';
              return (
                <div
                  key={item.id}
                  style={{ aspectRatio: itemRatio }}
                  className="group relative w-full overflow-hidden rounded-none border-b sm:border-r border-neutral-900/60 bg-neutral-950 block"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedProject(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedProject(item);
                      }
                    }}
                    className="relative w-full h-full block overflow-hidden cursor-pointer text-left"
                  >
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33.33vw, 25vw"
                      style={{ objectPosition: itemPosition }}
                      className="object-cover transform group-hover:scale-105 transition-transform duration-700 ease-out select-none"
                      quality={90}
                      loading={idx < 6 ? 'eager' : 'lazy'}
                      priority={idx < 4}
                      unoptimized={Boolean(item.image?.startsWith('http') || item.image?.startsWith('data:'))}
                    />

                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition-colors duration-300" />

                  <div className="absolute inset-0 p-6 sm:p-8 flex flex-col justify-between opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
                    <div className="flex justify-end">
                      <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-[#fec52d]/40 text-[#fec52d] text-[11px] font-mono uppercase tracking-wider">
                        {item.category}
                      </span>
                    </div>

                    <div className="flex items-end justify-between">
                      <div>
                        {item.year && (
                          <p className="text-[11px] font-mono text-[#fec52d] tracking-widest uppercase mb-1">
                            {item.year} {item.client ? `// ${item.client}` : ''}
                          </p>
                        )}
                        <h3 className="font-horas text-xl sm:text-2xl uppercase tracking-wide text-white drop-shadow-md">
                          {item.title}
                        </h3>
                        {item.director && (
                          <p className="text-xs font-mono text-neutral-400 mt-0.5">
                            Director: {item.director}
                          </p>
                        )}
                        {item.awards && (
                          <p className="text-[11px] font-mono text-[#fec52d] mt-1">
                            ★ {item.awards}
                          </p>
                        )}
                      </div>

                      <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white group-hover:bg-[#fec52d] group-hover:text-black transition-colors">
                        <ArrowUpRight className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                  </div>
              </div>
            );
          })}
          </div>
        </section>
      </div>

      {/* Project Gallery Popup Modal (Vertical Scroll) */}
      <ProjectGalleryModal project={selectedProject} onClose={() => setSelectedProject(null)} />
    </div>
  );
}
