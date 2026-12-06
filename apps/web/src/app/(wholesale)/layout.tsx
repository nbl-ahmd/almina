import '../globals.css';
import type { ReactNode } from 'react';
import { DynamicRoot } from '../../components/dynamic-root';
import { rootMetadata } from '../../lib/server/root-metadata';
export const generateMetadata = rootMetadata;
export default function WholesaleRootLayout({ children }: { children: ReactNode }) { return <DynamicRoot>{children}</DynamicRoot>; }
