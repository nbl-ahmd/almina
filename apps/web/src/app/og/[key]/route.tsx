import { ImageResponse } from 'next/og';
import { ogCards } from '../../../lib/og-cards';
// A fixed list of cards drawn at build time: no request input reaches the renderer, and there is nothing to compute per crawl.
export const dynamicParams = false;
export function generateStaticParams() { return Object.keys(ogCards).map(key => ({ key })); }
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const card = ogCards[(await params).key];
  if (!card) return new Response('Not found', { status: 404 });
  return new ImageResponse(
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: '#ffffff', color: '#1c1c1e', borderLeft: '28px solid #da3729' }}>
      <div style={{ display: 'flex', alignItems: 'center', fontSize: 34, fontWeight: 700, color: '#c42f22' }}>{card.tag}</div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 88, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>{card.title}</div>
        <div style={{ fontSize: 40, marginTop: 28, color: '#3d4152', lineHeight: 1.3 }}>{card.subtitle}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 34, color: '#686b78' }}>
        <span>alminapharmacy.com</span><span>Ras Al Khaimah, UAE</span>
      </div>
    </div>,
    { width: 1200, height: 630, headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400' } },
  );
}
