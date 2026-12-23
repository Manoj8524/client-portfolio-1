'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import type { WorkProjectItem } from '@/lib/contentStore';

interface ProjectGalleryModalProps {
  project: WorkProjectItem | null;
  onClose: () => void;
}

export default function ProjectGalleryModal({ project, onClose }: ProjectGalleryModalProps) {
  useEffect(() => {
    if (!project) return;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [project, onClose]);

  return (
    <AnimatePresence>
      {project && (() => {
        const modalImages = Array.from(
          new Set([project.image, ...(project.gallery || [])].filter(Boolean))
        );
        return (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            data-lenis-prevent
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-3 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-neutral-950 border border-neutral-800/90 overflow-hidden shadow-2xl"
            >
              {/* Sticky Modal Header */}
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-neutral-800/80 bg-neutral-950 shrink-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono uppercase tracking-[0.25em] text-[#fec52d]">
                    {project.category} {project.year ? `// ${project.year}` : ''}
                    {modalImages.length > 1 ? ` • ${modalImages.length} IMAGES` : ''}
                  </p>
                  <h2 className="font-horas text-lg sm:text-2xl uppercase tracking-wide text-white truncate">
                    {project.title}
                  </h2>
                  {(project.client || project.director) && (
                    <p className="text-xs font-mono text-neutral-400 mt-0.5 truncate">
                      {[project.client, project.director].filter(Boolean).join(' • ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-10 h-10 rounded-full bg-neutral-900 border border-neutral-700 hover:border-[#fec52d] text-white hover:text-[#fec52d] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  aria-label="Close popup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Vertical Scrollable Image Stack */}
              <div
                data-testid="works-modal-scroll"
                data-lenis-prevent
                className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-6 space-y-5"
              >
                {modalImages.map((imgUrl, mIdx) => (
                  <div
                    key={`${imgUrl}-${mIdx}`}
                    className="w-fit max-w-full mx-auto rounded-xl overflow-hidden bg-black/80 border border-neutral-800/80 shadow-lg"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt={`${project.title} - ${mIdx + 1}`}
                      loading={mIdx === 0 ? 'eager' : 'lazy'}
                      className="block w-auto max-w-full max-h-[82vh] h-auto object-contain select-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        );
      })()}
    </AnimatePresence>
  );
}
