export const trainingStrategies={
  exact_branch:'Prefer the exact locality link and verify the branch address',
  follow_location_menu:'Check the locations directory when the homepage lacks a branch link',
  check_faq:'Compare specials against the branch FAQ before routing conflicts',
  check_embeds:'Look for a public calendar embed',
  check_linked_documents:'Check venue-linked menus and schedule documents',
};

const supervisedRuns = {
  "backstage-bar": {
    "key": "backstage-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised public-site navigation",
    "pages": 2,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://backstagechattanooga.com/",
        "label": "Backstage Bar homepage",
        "reason": "Read its live music notice."
      },
      {
        "url": "https://choochoo.com/backstage-bar/",
        "label": "Chattanooga Choo Choo venue listing",
        "reason": "Compare a second official source before accepting a recurrence."
      }
    ],
    "checks": [
      {
        "label": "Live music",
        "expected": "Confirm a consistent branch-specific recurrence.",
        "found": "The venue lists Wednesday–Saturday. The property directory lists Wednesday, Friday, Saturday and Sunday.",
        "status": "unresolved",
        "section": "Hours and live music",
        "url": "https://choochoo.com/backstage-bar/",
        "handoff": "Schedule and Deals"
      }
    ],
    "review": "The confirmed result is a source conflict. Exact days are held.",
    "lesson": "Escalate conflicting official schedules and keep the owner calendar intact."
  },
  "urban-stack": {
    "key": "urban-stack-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised public-site navigation",
    "pages": 2,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://www.urbanstack.com/",
        "label": "Homepage",
        "reason": "Look for operational information in site navigation."
      },
      {
        "url": "https://www.urbanstack.com/faq",
        "label": "FAQ",
        "reason": "Read happy hour, weekly specials and standard operating hours."
      }
    ],
    "checks": [
      {
        "label": "Happy hour",
        "expected": "Weekday schedule and an exact offer.",
        "found": "Monday–Friday 11 AM–3 PM, $5 Five Wits draft pints.",
        "status": "matched",
        "section": "Happy Hour"
      },
      {
        "label": "Business hours",
        "expected": "Daily operating hours.",
        "found": "Daily 11 AM–10 PM.",
        "status": "matched",
        "section": "Hours of operation"
      },
      {
        "label": "Weekly specials",
        "expected": "Separate daily discounts.",
        "found": "Tuesday half-price High Tea, Wednesday $2 off whiskey flights, Thursday half-price Whiskey Smash and Orange Crush cocktails. Friday has listed fixed-price drinks.",
        "status": "matched",
        "section": "Weekly Specials"
      }
    ],
    "review": "The FAQ supplied both operating hours and specials. Offer-specific restrictions or normal prices missing from the evidence were left unknown.",
    "lesson": "Check the FAQ for branch-specific discounts and preserve fixed prices separately from percentage savings."
  },
  "big-chill": {
    "key": "big-chill-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised public-site navigation",
    "pages": 2,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://bigchillchatt.com/",
        "label": "Homepage",
        "reason": "Follow the Events navigation."
      },
      {
        "url": "https://bigchillchatt.com/events/",
        "label": "Events",
        "reason": "Read recurrence and restrictions in the event blocks."
      }
    ],
    "checks": [
      {
        "label": "Bingo",
        "expected": "Weekly day and hours.",
        "found": "Monday drag bingo, 7–9 PM.",
        "status": "matched",
        "section": "Monday activity block"
      },
      {
        "label": "Trivia",
        "expected": "Weekly day and hours.",
        "found": "Tuesday trivia, 7–9 PM.",
        "status": "matched",
        "section": "Tuesday activity block"
      },
      {
        "label": "Dinner with the Dolls",
        "expected": "Ordinal recurrence and age restriction.",
        "found": "First and third Saturday, 9–11 PM, ages 18 and over, no cover.",
        "status": "matched",
        "section": "Monthly event block"
      }
    ],
    "review": "The published HTML provided the schedule. Promotional imagery was linked but not used as the only evidence for any finding.",
    "lesson": "Read the event’s ordinal weekday and age restriction before formatting its recurrence."
  },
  "local-goat": {
    "key": "local-goat-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised public-site navigation",
    "pages": 3,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://www.local-goat.com/",
        "label": "Homepage",
        "reason": "Follow the exact Ooltewah location label."
      },
      {
        "url": "https://www.local-goat.com/ooltewah-drinks-menu",
        "label": "Ooltewah menu",
        "reason": "Confirm the branch, then use Upcoming Events."
      },
      {
        "url": "https://www.local-goat.com/events",
        "label": "Upcoming Events",
        "reason": "Distinguish all-location offers from branch-specific events."
      }
    ],
    "checks": [
      {
        "label": "Trivia",
        "expected": "Ooltewah-only recurring trivia.",
        "found": "Wednesday at 7 PM; Ooltewah only.",
        "status": "matched",
        "section": "Team Trivia"
      },
      {
        "label": "Happy hour",
        "expected": "All-branch window and discount.",
        "found": "Daily 3–6 PM, $1 off draft beer and wine by the glass.",
        "status": "matched",
        "section": "Happy Hour"
      },
      {
        "label": "Wine special",
        "expected": "All-branch recurrence and offer.",
        "found": "Saturday 11 AM–10 PM, half-price wine bottles.",
        "status": "matched",
        "section": "Half Price Wine"
      }
    ],
    "review": "Branch qualifier and recurrence were retained. The current owner-reviewed DEV calendar was not modified.",
    "lesson": "Check which branch a hosted calendar item names before assigning it to a venue."
  },
  "tivoli": {
    "key": "tivoli-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised JavaScript browser navigation",
    "pages": 3,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://tivolichattanooga.com/",
        "label": "Homepage",
        "reason": "Open the rendered Foundation site."
      },
      {
        "url": "https://tivolichattanooga.com/upcoming-events",
        "label": "View All Events",
        "reason": "Read venue labels on the shared calendar."
      },
      {
        "url": "https://tivolichattanooga.com/venue-event/48bacdc4-6f55-4aca-adff-f01e82432530",
        "label": "Josh Turner show detail",
        "reason": "Confirm the Tivoli venue label and event start."
      }
    ],
    "checks": [
      {
        "label": "Venue identity",
        "expected": "Distinguish the theater from other Foundation venues.",
        "found": "The calendar separately names Tivoli Theatre, Walker Theatre and Memorial Auditorium.",
        "status": "matched",
        "section": "Venue labels",
        "url": "https://tivolichattanooga.com/upcoming-events"
      },
      {
        "label": "Show detail",
        "expected": "Find showtime and official ticket evidence for a Tivoli-labeled performance.",
        "found": "Josh Turner, February 4 at 7:30 PM, with an official Ticketmaster link. The detail shows the month and day; year requires a separate check.",
        "status": "matched",
        "section": "Show detail"
      }
    ],
    "review": "The rendered page showed data that the text-only tool did not expose. A homepage renovation notice is not proof of cancellation of this future listing.",
    "lesson": "Use both the venue label and exact performance detail from multi-venue calendars."
  },
  "signal": {
    "key": "signal-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised public-site navigation",
    "pages": 3,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://www.thesignaltn.com/",
        "label": "Homepage",
        "reason": "Follow Shows."
      },
      {
        "url": "https://www.thesignaltn.com/shows",
        "label": "Shows",
        "reason": "Select a dated card and open its detail."
      },
      {
        "url": "https://www.thesignaltn.com/shows/detail/sister-hazel-1598765",
        "label": "Sister Hazel",
        "reason": "Check event start and doors separately."
      }
    ],
    "checks": [
      {
        "label": "Showtime",
        "expected": "Distinguish show start from doors.",
        "found": "December 10, 2026 show starts 8 PM; doors open 6:30 PM.",
        "status": "matched",
        "section": "Event Starts and Doors Open"
      },
      {
        "label": "Ticket link",
        "expected": "Verify the official seller link points to the same performance.",
        "found": "The observed linked show detail and results showed inconsistent provider labels across pages. Seller cross-check required.",
        "status": "unresolved",
        "section": "Buy Tickets",
        "url": "https://www.thesignaltn.com/shows",
        "handoff": "Schedule and Deals"
      }
    ],
    "review": "The exact performance starts at 8 PM. No event-level ticket URL was approved from this drill.",
    "lesson": "Verify the event heading as well as the linked card; search snapshots can be inconsistent."
  },
  "eastern": {
    "key": "eastern-navigation-2026-12-09",
    "checkedOn": "2026-12-09",
    "mode": "Supervised JavaScript browser navigation",
    "pages": 2,
    "toolCalls": null,
    "elapsedMs": null,
    "repeatedMentions": 0,
    "path": [
      {
        "url": "https://www.easternatl.com/",
        "label": "Homepage",
        "reason": "Follow Calendar."
      },
      {
        "url": "https://www.easternatl.com/calendar/",
        "label": "Calendar",
        "reason": "Wait for the public calendar rows to render."
      }
    ],
    "checks": [
      {
        "label": "December dates",
        "expected": "Read the rendered December schedule.",
        "found": "December 10 ROA at 8 PM; December 12 Club 1BD at 8 PM; December 17 XLOV at 7:30 PM; December 19 After the Masked Ball at 10 PM.",
        "status": "matched",
        "section": "Rendered December 2026 section"
      },
      {
        "label": "Ticket links",
        "expected": "Associate a separate ticket link with each performance.",
        "found": "Each December row displayed a ticket link. Exact destinations not individually validated.",
        "status": "unresolved",
        "section": "Ticket controls"
      }
    ],
    "review": "The text-only page was a shell. Normal browser rendering exposed four December listings after the calendar became visible.",
    "lesson": "When only a shell is visible, use a permitted browser and verify the calendar headings and event rows after they render."
  }
};

export const trainingCases=[
  {
    key:'blue-moose', name:'Blue Moose Chattanooga', website:'https://bluemooseburgersandwings.com/',
    run:{
      key:'homepage-navigation-2026-12-09', checkedOn:'2026-12-09', mode:'Supervised live navigation',strategy:'exact_branch',
      elapsedMs:1271, toolCalls:2, pages:2, repeatedMentions:2,
      path:[
        {url:'https://bluemooseburgersandwings.com/',label:'Homepage',reason:'Start from the official site and look for the Chattanooga branch under Locations.'},
        {url:'https://bluemooseburgersandwings.com/location/chattanooga/',label:'Chattanooga',reason:'Follow the exact city link and confirm the branch at 7035 Amin Dr.'},
      ],
      checks:[
        {label:'Branch',expected:'Chattanooga location at 7035 Amin Dr.',found:'7035 Amin Dr., Chattanooga, TN 37421',status:'matched',section:'Chattanooga contact block'},
        {label:'Phone',expected:'423-803-3118',found:'423-803-3118',status:'matched',section:'Chattanooga contact block'},
        {label:'Hours',expected:'Mon–Thu 11 AM–10 PM, Fri–Sat 11 AM–11 PM, Sun 11 AM–9 PM',found:'Mon–Thu 11 AM–10 PM, Fri–Sat 11 AM–11 PM, Sun 11 AM–9 PM',status:'matched',section:'Hours'},
        {label:'Recurring activity',expected:'Tuesday Singo at 7 PM Eastern',found:'One weekly Tuesday Singo at 7 PM Eastern. Singo is musical bingo.',status:'matched',section:'Specials & Events'},
        {label:'Happy hour and specials',expected:'Conflicting timing and discounts between two sections',found:'Specials lists weekdays 2–6 PM, half-price appetizers and liquor, and $2 off beer. FAQ lists different timing and drink prices.',status:'matched',section:'Specials & Events and FAQ',handoff:'Schedule and Deals'},
        {label:'Location menus',expected:'Two branch menu links',found:'Dinner and drink menus linked. Their contents were not needed to verify the page conflict.',status:'matched',section:'Branch menu links'},
        {label:'Profile photos',expected:'An image verified to depict this branch and cleared for WADUP reuse',found:'Page imagery was visible. Branch identity and reuse rights for a profile asset remain unresolved.',status:'unresolved',section:'Branch imagery'},
      ],
      review:'Six of seven evidence checks matched. The seventh requires asset-specific evidence and permission. Across the two selected pages there were zero false findings against the checked answers. Unlisted event recall and improvement after corrections were not measured.',
      lesson:'Start at Locations, choose the exact city label, and verify the street address before extracting schedules. Repeated blocks can describe the same series.',
    },
  },
  {key:'southside-social',name:'Southside Social',website:'https://www.thesouthsidesocial.com/',run:{
    key:'homepage-happening-2026-12-09',checkedOn:'2026-12-09',mode:'Supervised live navigation',
    pages:2,toolCalls:2,elapsedMs:1376,repeatedMentions:0,
    path:[
      {url:'https://www.thesouthsidesocial.com/',label:'Homepage',reason:'Inspect top navigation for event and specials labels.'},
      {url:'https://www.thesouthsidesocial.com/index.html',label:'What’s Happening',reason:'Follow the navigation to the schedule section of the same site.'},
    ],
    checks:[
      {label:'Weekly karaoke',expected:'Wednesday at 8 PM',found:'Wednesday at 8 PM under the Wednesday specials.',status:'matched',section:'What’s Happening'},
      {label:'Happy hour',expected:'Tuesday–Friday from 2–6 PM',found:'Tuesday–Friday from 2–6 PM. Advertised examples include $2 off draft beer and half-price house drinks.',status:'matched',section:'What’s Happening'},
      {label:'Bowling special',expected:'Tuesday half-price bowling at $9.99 per lane per hour',found:'Tuesday half-price bowling. The rates table says $9.99 per lane per hour and lists shoe rental separately.',status:'matched',section:'Bowling rates and Taco Tuesday'},
      {label:'Brunch',expected:'Sunday 11 AM–3 PM',found:'Sunday 11 AM–3 PM with separate drink specials and menu link.',status:'matched',section:'Sunday Brunch'},
      {label:'Contact and hours',expected:'1818 Chestnut St, 423-708-3280; closed Monday; Tue–Sun 11 AM–midnight',found:'1818 Chestnut St, 423-708-3280; closed Monday; Tue–Sun 11 AM–midnight. Kitchen closes at 11 PM.',status:'matched',section:'Visit'},
    ],
    review:'Five selected facts matched. The runner found an in-page schedule and did not infer a different start time or a separate event from the bowling discount.',
    lesson:'Look for in-page schedule sections when a menu link returns the homepage. Compare offer pricing against the corresponding rates table.',
  }},
  {key:'backstage-bar',name:'Backstage Bar',website:'https://backstagechattanooga.com/',run:supervisedRuns['backstage-bar']},
  {key:'urban-stack',name:'Urban Stack',website:'https://www.urbanstack.com/',run:supervisedRuns['urban-stack']},
  {key:'big-chill',name:'The Big Chill',website:'https://bigchillchatt.com/',run:supervisedRuns['big-chill']},
  {key:'local-goat',name:'Local Goat',website:'https://www.local-goat.com/',run:supervisedRuns['local-goat']},
  {key:'spare-time',name:'Spare Time',website:'https://www.sparetimeentertainment.com/',run:{
    key:'locations-lanes-flyer-2026-12-09',checkedOn:'2026-12-09',mode:'Supervised live navigation',
    pages:5,toolCalls:5,elapsedMs:4845,repeatedMentions:0,
    strategy:'check_linked_documents',
    path:[
      {url:'https://www.sparetimeentertainment.com/',label:'Homepage',reason:'Find the public Locations navigation.'},
      {url:'https://www.sparetimeentertainment.com/locations/',label:'Locations',reason:'Select the exact Hixson branch.'},
      {url:'https://www.sparetimeentertainment.com/hixson/',label:'Hixson',reason:'Confirm 5530 Hixson Pike and follow Lanes.'},
      {url:'https://www.sparetimeentertainment.com/hixson/lanes/',label:'Lanes',reason:'Open the linked Flyer under Open Play Specials.'},
      {url:'https://www.sparetimeentertainment.com/hixson/wp-content/uploads/sites/16/2026/10/Openbowling_Hixson_2026.pdf',label:'Open Play Specials flyer',reason:'Read page 1 without uploading or copying the asset.'},
    ],
    checks:[
      {label:'Branch and phone',expected:'5530 Hixson Pike, 423-843-2695',found:'5530 Hixson Pike, 423-843-2695',status:'matched',section:'Branch contact block and flyer page 1'},
      {label:'After Dark',expected:'Fri–Sat 10 PM–midnight, $15.99 per person',found:'Fri–Sat 10 PM–midnight, $15.99 per person',status:'matched',section:'Flyer page 1'},
      {label:'Strikes and Slices',expected:'Thursday 9–11 PM, $11.99 per person',found:'Thursday 9–11 PM, $11.99 per person',status:'matched',section:'Flyer page 1, cross-checked with branch Specials'},
      {label:'Wednesday half-off',expected:'Open to close, eligible games and bowling, shoe rental extra',found:'Wednesday 50% off those activities, with shoe rental excluded. Holiday exceptions affect hours.',status:'matched',section:'Flyer page 1',handoff:'Schedule and Deals'},
    ],
    review:'Four selected facts matched. The PDF was discovered by navigation. The run preserved pricing units and did not infer fixed Wednesday hours from an open-to-close offer.',
    lesson:'Check for a venue-linked flyer under the relevant activity page. Cross-check the branch name and hours before converting layout-dependent dates or open-to-close specials.',
  }},
  {key:'tivoli',name:'Tivoli',website:'https://tivolichattanooga.com/',run:supervisedRuns['tivoli']},
  {key:'signal',name:'The Signal',website:'https://www.thesignaltn.com/',run:supervisedRuns['signal']},
  {key:'eastern',name:'The Eastern',website:'https://www.easternatl.com/',run:supervisedRuns['eastern']},
];
