import { shopText as u } from '../lib/i18n-storefront';
import type { Locale } from '../lib/i18n';
import Link from './app-link';
import { StarIcon } from './storefront-icons';

export type ReviewSummary={items:{rating:number;displayName:string;title:string;body:string;createdAt:string;verifiedPurchase:true}[];ratingCount:number;average:number|null};
const dateIn = (value: string, locale: Locale) => new Date(value).toLocaleDateString(locale === 'ar' ? 'ar-AE' : 'en-AE');

/** Five stars filled to a real rating. The number is always written beside or inside it for screen readers. */
function Stars({ rating, locale }: { rating: number; locale: Locale }) {
  return <span className="stars" role="img" aria-label={locale === 'ar' ? `${rating} من 5` : `${rating} out of 5`}>
    {[1, 2, 3, 4, 5].map(star => <StarIcon key={star} weight={star <= Math.round(rating) ? 'fill' : 'regular'} aria-hidden="true" />)}
  </span>;
}

/** Published reviews only. Shoppers write them from an order in their account, which supplies the proof of purchase. */
export function ProductReviews({ reviews, locale = 'en' }: { reviews: ReviewSummary | null; locale?: Locale }) {
  const rated = Boolean(reviews?.ratingCount && reviews.average !== null);
  return <section className="product-reviews">
    <h2>{u(locale, 'Customer reviews')}</h2>
    <div className="reviews-summary">
      {rated ? <p className="reviews-average">{reviews!.average}</p> : null}
      <div>
        {rated ? <Stars rating={reviews!.average!} locale={locale} /> : null}
        <p>{rated ? locale === 'en' ? `${reviews!.average} out of 5 · ${reviews!.ratingCount} verified purchase reviews` : `${reviews!.average} من 5 · ${reviews!.ratingCount} تقييمات شراء موثقة`
          : reviews ? u(locale, 'Be the first to share your purchase experience.') : u(locale, 'Reviews are temporarily unavailable.')}</p>
        <p>{u(locale, 'Bought this product? Rate it from your order.')}</p>
      </div>
      <Link className="reviews-orders" href="/account/orders">{u(locale, 'My orders')}</Link>
    </div>
    {reviews?.items.length ? <div className="reviews-list">{reviews.items.map((review, index) => <article key={index}>
      <div className="review-head"><Stars rating={review.rating} locale={locale} /><strong>{review.displayName}</strong></div>
      {review.title ? <h3>{review.title}</h3> : null}
      <p>{review.body}</p>
      <small>{locale === 'en' ? 'Verified purchase · ' : 'شراء موثق · '}{dateIn(review.createdAt, locale)}</small>
    </article>)}</div> : null}
  </section>;
}
