'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowUpRight, X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { SiteContent, WorkProjectItem } from '@/lib/contentStore';
import { resolveCardRatio } from '@/lib/ratioUtils';
import { fetchSiteContent, subscribeSiteContent } from '@/lib/clientContent';
import initialContent from '@/data/siteContent.json';

function WorksContent() {
  const searchParams = useSearchParams();
  const rawCategory = searchParams.get('category');
  const [content, setContent] = useState<SiteContent>(initialContent as unknown as SiteContent);

  // Sync latest updates from content store on mount and throttled on tab focus
  useEffect(() => {
    let active = true;
    const syncContent = (maxAgeMs = 30_000) => {
      void fetchSiteContent({ maxAgeMs }).then((data) => {
        if (active && data && data.works) {
          setContent(data);
        }
      });
    };
    syncContent(30_000);
    const onFocus = () => syncContent(15_000);
    window.addEventListener('focus', onFocus);
    const unsubscribe = subscribeSiteContent((data) => {
      if (active && data.works) setContent(data);
    });
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      unsubscribe();
    };
  }, []);

  const { works } = content;
  const categories = (works?.categories || [
    'BRANDING',
    'FILM POSTERS',
    'SOCIAL MEDIA CREATIVES',
    'PRINT & ADS',
  ]).filter((c) => c.toUpperCase() !== 'ALL');

  const getInitialTab = (): string => {
    if (!rawCategory) return categories[0] || 'BRANDING';
    const normalized = decodeURIComponent(rawCategory).toUpperCase().replace(/\+/g, ' ').trim();
    const found = categories.find((c) => c.toUpperCase() === normalized);
    return found || categories[0] || 'BRANDING';
  };

  const [activeTab, setActiveTab] = useState<string>(getInitialTab);
  const [selectedProject, setSelectedProject] = useState<WorkProjectItem | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedProject) return;
      const imgs = [selectedProject.image, ...(selectedProject.gallery || [])].filter(Boolean);
      if (e.key === 'Escape') setSelectedProject(null);
      else if (e.key === 'ArrowRight' && imgs.length > 1) setActiveImageIdx((i) => (i + 1) % imgs.length);
      else if (e.key === 'ArrowLeft' && imgs.length > 1) setActiveImageIdx((i) => (i - 1 + imgs.length) % imgs.length);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedProject]);

  const scrollToCategoryTabs = (behavior: ScrollBehavior = 'smooth') => {
    const el = document.getElementById('works-category-tabs');
    if (el) {
      const yOffset = -76;
      const y = el.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: Math.max(0, y), behavior });
    }
  };

  useEffect(() => {
    if (rawCategory) {
      const normalized = decodeURIComponent(rawCategory).toUpperCase().replace(/\+/g, ' ').trim();
      const found = categories.find((c) => c.toUpperCase() === normalized);
      if (found) {
        setActiveTab(found);
      }
      const timer = setTimeout(() => {
        scrollToCategoryTabs('smooth');
      }, 150);
      return () => clearTimeout(timer);
    } else if (activeTab === 'ALL' && categories.length > 0) {
      setActiveTab(categories[0]);
    }
  }, [rawCategory, categories]);

  // Handle in-page navigation from Services dropdown
  useEffect(() => {
    const handleCategoryChange = (e: Event) => {
      const customEvent = e as CustomEvent<string>;
      if (customEvent.detail) {
        const found = categories.find((c) => c.toUpperCase() === customEvent.detail.toUpperCase());
        if (found) {
          setActiveTab(found);
        }
      }
      setTimeout(() => {
        scrollToCategoryTabs('smooth');
      }, 50);
    };

    window.addEventListener('works-category-change', handleCategoryChange);
    return () => window.removeEventListener('works-category-change', handleCategoryChange);
  }, [categories]);

  const allProjects = works?.projects || [];
  const defaultGridRatio = works?.gridAspectRatio || '2/3';

  // Pre-index projects by category in O(N) once for O(1) tab switching
  const projectsByCategory = useMemo(() => {
    const map = new Map<string, WorkProjectItem[]>();
    for (const item of allProjects) {
      const key = (item.category || '').toUpperCase();
      const list = map.get(key);
      if (list) list.push(item);
      else map.set(key, [item]);
    }
    return map;
  }, [allProjects]);

  const filteredItems = projectsByCategory.get(activeTab.toUpperCase()) || [];

  return (
    <div
      className="w-full bg-black text-white font-ppmori overflow-x-hidden p-0 m-0 selection:bg-[#fec52d] selection:text-black"
    >
      {/* =========================================================================
          HERO BANNER: EDITABLE WORKS BANNER (Customizable Image & Height)
          ========================================================================= */}
      {(() => {
        const heightVal = works?.heroHeight ?? 100;
        const unit = works?.heroHeightUnit || 'vh';
        const heightStyle = unit === 'vh' ? `${heightVal}vh` : `${heightVal}px`;
        const hasBgImage = Boolean(works?.backgroundImage && works.backgroundImage.trim() !== '');

        return (
          <section
            id="works-hero-banner"
            style={{ minHeight: heightStyle, height: heightStyle }}
            className="relative w-full flex flex-col justify-center overflow-hidden p-0 m-0 pt-20 transition-all duration-300"
          >
            {hasBgImage ? (
              <div className="absolute inset-0 z-0">
                <Image
                  src={works!.backgroundImage!}
                  alt="Works Background"
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover object-center select-none"
                  quality={92}
                  unoptimized={Boolean(works?.backgroundImage?.startsWith('http') || works?.backgroundImage?.startsWith('data:'))}
                />
                {/* Left-to-right dark gradient for text legibility, preserving right-side artwork */}
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-transparent z-1" />
                {/* Bottom vignette */}
                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent z-1"
                  style={{ opacity: works?.heroOverlayOpacity ?? 0.4 }}
                />
              </div>
            ) : (
              /* Clean Minimal Solid Black / Subtle Radial Ambient Glow when image is removed */
              <div className="absolute inset-0 z-0 bg-black bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-neutral-900/60 via-black to-black" />
            )}

            {/* Left-aligned content block exactly matching reference layout */}
            <div className="relative z-10 w-full flex flex-col justify-center items-start px-8 sm:px-16 md:px-20 lg:px-28 max-w-5xl">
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
          </section>
        );
      })()}

      {/* =========================================================================
          CATEGORY NAVIGATION TABS
          ========================================================================= */}
      <section
        id="works-category-tabs"
        className="sticky top-20 z-30 w-full bg-black border-y border-neutral-900/80 py-3 sm:py-4 px-3 sm:px-6 shadow-[0_8px_20px_rgba(0,0,0,0.7)] scroll-mt-20"
      >
        <div className="max-w-7xl mx-auto flex items-center justify-start sm:justify-center w-full overflow-hidden">
          <nav className="flex items-center gap-2 sm:gap-6 md:gap-8 overflow-x-auto no-scrollbar py-1 px-1 sm:px-0 select-none scroll-smooth w-full sm:w-auto">
            {categories.map((cat) => {
              const isActive = activeTab === cat;
              return (
                <button
                  key={cat}
                  onClick={() => {
                    setActiveTab(cat);
                    if (typeof window !== 'undefined') {
                      const url = new URL(window.location.href);
                      url.searchParams.set('category', cat.replace(/ /g, '+'));
                      window.history.replaceState(null, '', url.toString());
                    }
                  }}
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

      {/* =========================================================================
          PORTFOLIO GRID: 4 Columns (Dynamic Category & Grid Aspect Ratios)
          ========================================================================= */}
      <section id="work-grid" className="w-full p-0 m-0 bg-black">
        <motion.div
          layout
          className="w-full grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-0 p-0 m-0"
        >
          <AnimatePresence mode="popLayout">
            {filteredItems.map((item, idx) => {
              // 1. Individual project override -> 2. Category ratio -> 3. Active tab ratio -> 4. Global grid ratio
              const itemRatio = resolveCardRatio(
                item.aspectRatio,
                item.category,
                activeTab,
                works?.categoryRatios,
                works?.gridAspectRatio || defaultGridRatio
              );
              const itemPosition = item.objectPosition || 'center';
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, delay: idx * 0.03 }}
                  style={{ aspectRatio: itemRatio }}
                  onClick={() => {
                    setSelectedProject(item);
                    setActiveImageIdx(0);
                  }}
                  className="group relative w-full overflow-hidden rounded-none border-b sm:border-r border-neutral-900/60 bg-neutral-950 block cursor-pointer"
                >
                  <div className="relative w-full h-full block overflow-hidden">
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
              </motion.div>
            );
          })}
          </AnimatePresence>
        </motion.div>
      </section>

      {/* =========================================================================
          PROJECT GALLERY POPUP MODAL (Works across all categories)
          ========================================================================= */}
      <AnimatePresence>
        {selectedProject && (() => {
          const modalImages = [selectedProject.image, ...(selectedProject.gallery || [])].filter(Boolean);
          const currentImg = modalImages[activeImageIdx] || selectedProject.image;
          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedProject(null)}
              className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-5xl flex flex-col gap-4"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.25em] text-[#fec52d]">
                      {selectedProject.category} {selectedProject.year ? `// ${selectedProject.year}` : ''}
                    </p>
                    <h2 className="font-horas text-xl sm:text-3xl uppercase tracking-wide text-white">
                      {selectedProject.title}
                    </h2>
                    {(selectedProject.client || selectedProject.director) && (
                      <p className="text-xs font-mono text-neutral-400 mt-0.5">
                        {[selectedProject.client, selectedProject.director].filter(Boolean).join(' • ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedProject(null)}
                    className="w-10 h-10 rounded-full bg-neutral-900 border border-neutral-700 hover:border-[#fec52d] text-white hover:text-[#fec52d] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    aria-label="Close popup"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Main Image Viewer */}
                <div className="relative w-full h-[60vh] sm:h-[70vh] rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-800 flex items-center justify-center">
                  <Image
                    src={currentImg}
                    alt={`${selectedProject.title} - ${activeImageIdx + 1}`}
                    fill
                    className="object-contain select-none"
                    quality={95}
                    unoptimized={Boolean(currentImg?.startsWith('http') || currentImg?.startsWith('data:'))}
                  />

                  {modalImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveImageIdx((i) => (i - 1 + modalImages.length) % modalImages.length)}
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 border border-white/20 hover:border-[#fec52d] text-white hover:text-[#fec52d] flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="Previous image"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveImageIdx((i) => (i + 1) % modalImages.length)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/70 border border-white/20 hover:border-[#fec52d] text-white hover:text-[#fec52d] flex items-center justify-center transition-colors cursor-pointer"
                        aria-label="Next image"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Thumbnail Strip */}
                {modalImages.length > 1 && (
                  <div className="flex items-center justify-center gap-2.5 overflow-x-auto py-1">
                    {modalImages.map((imgUrl, mIdx) => (
                      <button
                        key={mIdx}
                        type="button"
                        onClick={() => setActiveImageIdx(mIdx)}
                        className={`relative w-14 h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                          mIdx === activeImageIdx
                            ? 'border-[#fec52d] scale-105'
                            : 'border-neutral-800 opacity-60 hover:opacity-100'
                        }`}
                      >
                        <Image
                          src={imgUrl}
                          alt={`Thumb ${mIdx + 1}`}
                          fill
                          className="object-cover"
                          unoptimized={Boolean(imgUrl?.startsWith('http') || imgUrl?.startsWith('data:'))}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}

export default function WorksPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full min-h-screen bg-black text-white font-ppmori pt-20 flex flex-col items-center justify-center">
          <div className="text-center px-6">
            <p className="text-xs font-mono uppercase tracking-[0.3em] text-[#fec52d] mb-4">// PORTFOLIO ARCHIVE</p>
            <h1 className="font-horas text-5xl sm:text-7xl uppercase tracking-tighter text-white">SELECTED ARCHIVE</h1>
          </div>
        </div>
      }
    >
      <WorksContent />
    </Suspense>
  );
}
