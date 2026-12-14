# DEV inventory reconciliation and photo rights

A read-only comparison matched 615 publicly readable production venue UUIDs against all 413 DEV venue rows. The public DEV count is 400. All 400 match production by UUID. The 117 protected discovery records are separate and share zero UUIDs with the public production inventory.

## The 215-record public gap

| Production primary category | Production public | Same UUID public in DEV | Same UUID excluded in DEV | UUID absent from DEV |
|---|---:|---:|---:|---:|
| Restaurants | 376 | 295 | 0 | 81 |
| Bars & Nightlife | 64 | 40 | 0 | 24 |
| Outdoors | 64 | 11 | 10 | 43 |
| Coffee | 27 | 9 | 0 | 18 |
| Shopping | 39 | 22 | 0 | 17 |
| Must-See | 15 | 3 | 0 | 12 |
| Activities | 20 | 13 | 3 | 4 |
| Events | 8 | 5 | 0 | 3 |
| Sports | 2 | 2 | 0 | 0 |
| **Total** | **615** | **400** | **13** | **202** |

The table groups matched rows by their **production** primary category. DEV category assignments were revised, so these are reconciliation buckets rather than DEV navigation counts.

- **13 intentional DEV exclusions.** Ten ordinary parks or dog parks and three golf courses remain stored with regional exclusion. The parks are Red Bank Dog Park, Mountain Creek Road Park, John C. Wilson Memorial Park, Caruthers Park, Boynton Park, Chattanooga Chew Chew Canine Park, East Ridge Dog Park, St. Elmo Park, Harris-Johnson Park and Tatum Park. The courses are Brainerd, Brown Acres and Moccasin Bend.
- **202 absent UUIDs.** All are labeled `google_places` in production. Six have operator-confirmed aliases with a public DEV keeper: Sushi Nabe, Pizza Bros Northshore, The Boneyard, Firebirds Wood Fired Grill, Old Man Rivers Table & Tavern and Taco Mamacita Northshore. These should stay under their existing DEV IDs.
- **196 absent after alias reconciliation.** The retained triage has 29 with a concrete independent source path, 12 needing identity or taxonomy review, seven with a same-name DEV listing that still needs branch verification, and 148 unresolved. Those groups are mutually exclusive. A source path alone does not establish eligibility, accurate visitor access, or field-level reuse rights. Some paths point to ordinary parks that still need the current eligibility screen.
- **Why the count moved.** DEV started at 234 visible listings. Twenty approved open-data pilot restorations and 157 follow-up restorations brought it to 411 before the category update. The 13 exclusions and two separately restored landmarks, Ruby Falls and Rock City Gardens, brought the public count to 400. Those two landmarks reduce the older 204-row production-only ledger to 202. The existing row-level source and alias dispositions are in the workspace file `WADUP Venue Inventory Review/Regional Scale/Follow-up/Production-only-triage.csv`.

For the 29 source paths, start with eligible attractions and operator-confirmed branches. The Chickamauga Battlefield Visitor Center and Sunset Rock Climbing Crag have official federal material. Oddstory Greenhouse and Hamilton Place Mellow Mushroom have branch-specific operator pages. Confirm access point, operating status, existing DEV aliases and each source's terms before preparing an intake proposal. Preserve the existing WADUP UUID and eligible manual fields. Use independently sourced listing facts and licensed spatial data, with Google Place IDs retained only where permitted as identity cross-references. [Visitor center](https://www.nps.gov/chch/learn/historyculture/chickamauga-battlefield.htm) · [Sunset Rock trail map](https://www.nps.gov/chch/planyourvisit/upload/Lookout-Mountain-Battlefield-Trail-Map.pdf) · [Oddstory](https://www.oddstorybrewing.co/central-taproom) · [Hamilton Place Mellow Mushroom](https://www.mellowmushroom.com/locations/tn/chattanooga/2318-lifestyle-way/)

## Google-linked covers

The prior cover audit found **225 Google-linked production cover references**, one independent WADUP-hosted cover already linked in DEV, and 389 production venues without a cover reference. The 225 values point to the Places Photo proxy. That proxy downloads the image from Google on a cache miss. A production link, a cache header, or a project key restriction does not grant DEV reuse rights or guarantee that a page visit will make zero provider requests. No separate contractual exception authorizing reuse was established in the available records.

Google's standard terms prohibit caching Google Maps Content outside express service-specific allowances and prohibit extracting or rehosting it outside the service. The Places Photo documentation says photo resource names cannot be cached and may expire. Authorized live rendering requires the prescribed credits wherever a photo has author attribution. Google identifies Place Photos as a separately metered SKU. Redirecting DEV to the production proxy, copying bytes, or saving the references in DEV fails the current rights or zero-request requirement. Keep the Google references out of DEV. If a business owns one of the underlying photos, a copy supplied directly with permission can be reviewed as independent media. [Google Maps Platform terms §3.2.3](https://cloud.google.com/maps-platform/terms) · [Service-specific terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) · [Place Photos](https://developers.google.com/maps/documentation/places/web-service/place-photos) · [Places usage and billing](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing)

## Free image sources, in priority order

| Source | Practical use and clearance |
|---|---|
| Business or photographer with the rights | Use the existing venue cover or business gallery upload path. Get a photo taken at the exact branch and written permission for WADUP web and mobile display, storage, thumbnailing and cropping. Record the rights holder, asset, attribution, permitted use, and any expiry. |
| Ruby Falls media room | The operator offers a library of approved media images and a PR contact. Confirm the selected asset is cleared for a durable WADUP listing and mobile crops, since the public media-room page does not specify those terms. |
| Chattanooga Tourism and Tennessee Tourism libraries | Chattanooga Tourism describes editorial and promotional use. Tennessee Tourism uses specific releases, including restrictions selected by the contributor. Confirm the exact asset's credit and license scope before using it as a listing cover. |
| NPS visitor center photograph | The official Chickamauga Battlefield page labels the visitor-center photograph “NPS Photo.” This is a strong free candidate when the venue itself is ready. Use the specific credited asset and verify that it carries no separate third-party restriction. NPS media gallery images without a clear credit remain on hold. |
| Creative Discovery Museum on Commons | The exact 2015 exterior photograph is Acdixon's own work and marked CC0. It is the lowest-friction independent photo candidate. Check the older exterior against today's venue before use. |
| Hunter Museum on Commons | The exact 2022 exterior photograph is JJonahJackalope's own work under CC BY-SA 4.0. Credit the creator, link the asset and license, mark edits, and distribute any adaptation under the same or a compatible license. Use an existing attribution surface or hold the image until credits can be preserved. |

[Ruby Falls media room](https://www.rubyfalls.com/media/) · [Chattanooga Tourism digital assets](https://www.visitchattanooga.com/media/digital-assets/) · [Tennessee Tourism submissions and releases](https://industry.tnvacation.com/submit-content) · [NPS credited visitor-center image](https://www.nps.gov/chch/learn/historyculture/chickamauga-battlefield.htm) · [NPS photo rights guidance](https://home.nps.gov/subjects/heritagetravel/frequently-asked-questions.htm) · [Creative Discovery Museum file](https://commons.wikimedia.org/wiki/File:Creative_Discovery_Museum.jpg) · [Hunter Museum file](https://commons.wikimedia.org/wiki/File:Hunter_Museum_of_American_Art,_Chattanooga.jpg)

Bad Daddy's site restricts commercial reuse of its material without written permission. A branch-supplied file and release is the appropriate image source for that restaurant. No official imagery was downloaded, copied, or uploaded during this review. [Bad Daddy’s terms](https://www.baddaddysburgerbar.com/terms-and-conditions)

## Bad Daddy's Monday wings

The December 9 DEV tracker already had the location, regional offer page and menu PDF and explicitly held the local schedule and terms. It recorded no official social source and no sourced occurrence. The absence in WADUP follows that evidence gap. There is no corresponding stored schedule, legacy event, private lead or Hot Deal research row indicating that the offer was published and lost.

The official Chattanooga ordering menu lists a standard wing order, and the official location directory confirms the restaurant and branch phone. The Tennessee/Oklahoma happy-hour PDF confirms the separate weekday 3–6 p.m. Eastern menu. It does not establish the 50-cent promotion. The Foothills operator's Colorado listing confirms there was a Sunday/Monday campaign in that market, with a dine-in requirement, six-wing minimum and ten wings per round per person. Those are Colorado terms, and cannot establish Chattanooga hours, participating dates, restrictions or ending date. Searches of the accessible public sources did not verify a Chattanooga-specific post. Facebook indexing restrictions limited that channel.

The remaining official confirmation channel is the Chattanooga branch at (423) 475-5948 or the corporate contact form. Ask whether the Chattanooga location currently participates, which days and local hours apply, when the promotion ends, and what dine-in, minimum, maximum or game-time terms apply. No outreach was sent. Keep the offer unpublished and any exceptional designation subject to separate explicit approval. [Official branch ordering menu](https://www.baddaddysburgerbar.com/bad-daddys-burger-bar-chattanooga/order) · [Official locations and Chattanooga phone](https://www.baddaddysburgerbar.com/find-us/) · [Tennessee/Oklahoma menu](https://www.baddaddysburgerbar.com/m/tennessee-oklahoma/pdf) · [Colorado promotion directory](https://reindeer-perch-tecl.squarespace.com/store-promotions) · [Official contact form](https://www.baddaddysburgerbar.com/contact)

No application code, databases, deployments, staged records, or pilot controls were changed. Ticketmaster remains deferred.
