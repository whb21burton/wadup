export const trainingStrategies={
  exact_branch:'Prefer the exact locality link and verify the branch address',
  follow_location_menu:'Check the locations directory when the homepage lacks a branch link',
  check_faq:'Compare specials against the branch FAQ before routing conflicts',
  check_embeds:'Look for a public calendar embed',
  check_linked_documents:'Check venue-linked menus and schedule documents',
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
        {label:'Recurring activity',expected:'Tuesday Singo at 7 PM Eastern',found:'One weekly Tuesday Singo at 7 PM Eastern',status:'matched',section:'Specials & Events'},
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
  {key:'backstage-bar',name:'Backstage Bar',website:'https://backstagechattanooga.com/'},
  {key:'urban-stack',name:'Urban Stack',website:'https://www.urbanstack.com/'},
  {key:'big-chill',name:'The Big Chill',website:'https://bigchillchatt.com/'},
  {key:'local-goat',name:'Local Goat',website:'https://www.local-goat.com/'},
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
  {key:'tivoli',name:'Tivoli',website:'https://tivolichattanooga.com/'},
  {key:'signal',name:'The Signal',website:'https://www.thesignaltn.com/'},
  {key:'eastern',name:'The Eastern',website:'https://www.easternatl.com/'},
];
