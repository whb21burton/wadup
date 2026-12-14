# DEV rankings, specials, and venue photo audit

## Ranked map pins

The previous map let the label collision pass hide the name and score while leaving the rank badge visible. Its zoom rules also clipped long names to fixed widths. The display now uses ranks 1–5. Ranked names wrap at the existing width and remain visible when pins crowd together. The rating, sorting, eligibility, and weighting calculations are unchanged.

## Bad Daddy’s Burger Bar, Chattanooga

WADUP-DEV venue `e4c0b081-70b3-4d41-819b-67ea56e32fee` was researched on December 9. The team checked the Chattanooga branch, regional offer page, and a daily-specials PDF. It recorded a held result because the exact branch schedule and terms were unclear. The DEV schedule, legacy events, private research leads, and Hot Deal research contain no entry for this offer. The reviewed history shows a documented hold before publication.

Bad Daddy’s identifies the participating Chattanooga branch at 1924 Gunbarrel Road #104 and lists its separate weekday happy hour from 3 to 6 p.m. Eastern. The Tennessee/Oklahoma menu does not list 50-cent wings. The company’s Georgia/North Carolina daily specials are for those markets. The Foothills shopping center in Colorado advertises a 50-cent Sunday and Monday campaign with dine-in and quantity restrictions. Its listing does not establish Chattanooga participation, applicable hours, dates, or restrictions. Keep the wing offer unpublished until the Chattanooga operator confirms the branch-specific terms. Exceptional status requires a separate approval. [Official happy-hour locations](https://www.baddaddysburgerbar.com/happy-hour) · [Tennessee/Oklahoma menu](https://www.baddaddysburgerbar.com/m/tennessee-oklahoma/pdf) · [Georgia/North Carolina specials](https://www.baddaddysburgerbar.com/m/daily-specials) · [Foothills promotion directory](https://reindeer-perch-tecl.squarespace.com/store-promotions)

## Production and DEV photo comparison

The public production Data API returned all 615 visible listings. Of those, 225 desktop covers reference Google Places Photos, one is a public WADUP Storage cover, and 389 have no desktop cover reference. There are zero mobile-specific covers and zero nonempty legacy Google galleries in those public rows. DEV has 400 public venues, one desktop cover, zero mobile-specific covers, and no legacy Google gallery references. The one WADUP cover belongs to Blue Moose and the same venue ID and reference are already present in DEV. The public storage object returned HTTP 200 as a JPEG. The profile uses the desktop cover on mobile when there is no mobile-specific cover.

The missing images result from the lack of eligible image references in the DEV inventory. The remaining production covers call Google Place Photos. No provider images were requested or transferred and no additional stored cover was eligible for restoration. The comparison covers listing cover references and the legacy Google gallery field. Owner-uploaded business galleries and customer review photos are separate features. [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) · [Google Place Photos retention rules](https://developers.google.com/maps/documentation/places/web-service/place-photos)

## Other parity findings

Public inventory remains smaller in DEV, with 400 visible venues versus 615 in production. The 117 staged venues are intentionally protected, excluded from public rankings, and preserved as staged. Ticketmaster remains deferred. Earlier inventory checks documented missing addresses, descriptions, phone numbers, and schedules. A full authenticated parity audit of saved places, profiles, reviews, and business galleries was outside this ranking, special, and photo comparison. No unrelated feature changes were made.
