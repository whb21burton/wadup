import {businessMediaUrl} from '../../lib/business-listing';
import {menuPrice} from '../../lib/business-menu';

function CustomerDishReview({review}) {
  const photo=typeof review.photo_path==='string' && /^[a-f0-9-]{36}\/[a-f0-9-]{36}\.webp$/.test(review.photo_path)
    ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/food-rating-photos/${review.photo_path}`
    : null;
  return <article className="review-card">
    <strong>{review.score}/10</strong>
    {review.content && <p className="review-content">{review.content}</p>}
    {photo && <div className="review-photos"><img src={photo} alt="Customer food photo" loading="lazy"/></div>}
  </article>;
}

export default function PublicMenu({menu}) {
  if (!menu?.dishes?.length && !menu?.unlisted?.length) return null;
  return <section className="venue-section" aria-labelledby="venue-menu-heading">
    <h2 id="venue-menu-heading">Menu and dish reviews</h2>
    {menu.dishes.map(dish=><article className="review-card" key={dish.id}>
      <h3>{dish.name}</h3>
      {dish.description && <p>{dish.description}</p>}
      {dish.price_cents!==null && <p>{menuPrice(dish.price_cents)}</p>}
      {dish.photo_path && <div className="review-photos">
        <img src={businessMediaUrl(dish.photo_path)} alt={'Official business photo of '+dish.name} loading="lazy"/>
      </div>}
      {dish.raters>0 && <p>{dish.score} / 10 · {dish.raters} {dish.raters===1?'rater':'raters'}</p>}
      {dish.ranking!==null && <p>#{dish.ranking} in this category on the menu</p>}
      {dish.reviews.length>0 && <details>
        <summary>Customer dish reviews</summary>
        {dish.reviews.map(review=><CustomerDishReview key={review.id} review={review}/>)}
      </details>}
    </article>)}
    {menu.unlisted.length>0 && <details>
      <summary>Unlisted dish reviews</summary>
      {menu.unlisted.map(review=><div key={review.id}>
        <h3>{review.name ?? 'Other / Not Listed'}</h3>
        <CustomerDishReview review={review}/>
      </div>)}
    </details>}
  </section>;
}
