'use client';
import { createContext, useContext } from 'react';

/** `keep` is the list of the product's existing photos that stay; null means the gallery has not been edited. */
export type PendingPhotos = { files: File[]; setFiles: (files: File[]) => void; keep: string[] | null; setKeep: (keep: string[] | null) => void };
export const PendingPhotosContext = createContext<PendingPhotos | null>(null);
export const usePendingPhotos = () => useContext(PendingPhotosContext);
